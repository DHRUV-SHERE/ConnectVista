const logger = require('../utils/logger');
const User = require('../models/User');
const ServiceSeeker = require('../models/ServiceSeeker');
const ServiceProvider = require('../models/ServiceProvider');
const Service = require('../models/Service');
const Token = require('../models/Token');
const { generateTokens, verifyRefreshToken, hashToken } = require('../utils/jwtUtils');
const emailService = require('../services/emailService');
const transactionalEmail = require('../services/transactionalEmail');
const { notifyAdmins } = require('../services/notificationService');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const geocodingService = require('../services/geocodingService');
const { revokeUserSessions } = require('../services/sessionService');

const BCRYPT_ROUNDS = 12;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REFRESH_GRACE_MS = 10 * 1000; // reuse of a just-rotated refresh token is tolerated this long
const hashPassword = (plain) => bcrypt.hash(plain, BCRYPT_ROUNDS);
// Pre-computed hash used to equalise timing when the account does not exist
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', BCRYPT_ROUNDS);

// Cross-site cookie (Vercel frontend -> Render API) needs SameSite=None; Secure in production
const refreshCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  maxAge: REFRESH_TTL_MS,
  path: '/api/auth'
});

const issueRefreshToken = async (req, user) => {
  const { accessToken, refreshToken } = generateTokens(user);
  await Token.create({
    userId: user._id,
    refreshToken: hashToken(refreshToken),
    userAgent: (req.headers['user-agent'] || 'unknown').slice(0, 255),
    ipAddress: req.ip || 'unknown',
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS)
  });
  return { accessToken, refreshToken };
};

const forgotPassword = async (req, res) => {
  const generic = {
    success: true,
    message: 'If an account exists for that email, a reset link has been sent.'
  };
  try {
    const email = String(req.body.email || '').toLowerCase().trim();

    const user = await User.findOne({ email });
    if (!user || user.isActive === false) {
      // Same response either way: no account enumeration
      return res.json(generic);
    }

    // Generate reset token (only the hash is stored)
    const resetToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = crypto.createHash('sha256').update(resetToken).digest('hex');
    user.resetPasswordExpires = Date.now() + 3600000; // 1 hour
    await user.save();

    let userName = 'User';
    if (user.role === 'provider') {
      const provider = await ServiceProvider.findOne({ userId: user._id }).select('name').lean();
      if (provider) userName = provider.name;
    } else if (user.role === 'seeker') {
      const seeker = await ServiceSeeker.findOne({ userId: user._id }).select('name').lean();
      if (seeker) userName = seeker.name;
    }

    // Preferred: email the link from the server so the token never reaches the browser
    if (emailService.isConfigured()) {
      try {
        await emailService.sendPasswordResetEmail({ to: user.email, name: userName, token: resetToken });
      } catch (mailErr) {
        logger.error('Reset email failed', { error: mailErr.message });
      }
      return res.json({ ...generic, data: { emailSent: true } });
    }

    // Legacy fallback (client-side EmailJS). Returning the token to the caller lets ANYONE reset
    // ANY account, so it is only enabled when EXPOSE_RESET_TOKEN=true is set explicitly
    // (never inferred from NODE_ENV).
    if (process.env.EXPOSE_RESET_TOKEN === 'true') {
      return res.json({
        success: true,
        message: 'Reset token generated',
        data: { userName, resetToken, email: user.email }
      });
    }

    logger.warn('Password reset requested but no SMTP configured and EXPOSE_RESET_TOKEN is not enabled');
    return res.json(generic);
  } catch (error) {
    logger.error('Forgot password error', { error: error.message });
    res.status(500).json({ success: false, message: 'Server error processing forgot password' });
  }
};

const resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body;

    // Hash the token from the URL to compare with the one in DB
    const resetPasswordToken = crypto
      .createHash('sha256')
      .update(token)
      .digest('hex');

    const user = await User.findOne({
      resetPasswordToken,
      resetPasswordExpires: { $gt: Date.now() }
    }).select('+password');

    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired reset token'
      });
    }

    // Hash new password
    user.password = await hashPassword(password);
    
    await user.save();
    // Single-use token: clear it explicitly (the fields are select:false, so do not rely on doc change tracking)
    await User.updateOne({ _id: user._id }, { $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 } });

    // Invalidate every existing session (refresh tokens, outstanding access tokens, sockets)
    await revokeUserSessions(user._id);

    res.json({
      success: true,
      message: 'Password reset successfully'
    });

  } catch (error) {
    logger.error('Reset password error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Server error resetting password'
    });
  }
};

const signup = async (req, res) => {
  try {
    const { email, phone, password, role, ...profileData } = req.body;


    // Validate required fields
    if (!email || !phone || !password || !role) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: email, phone, password, and role are required'
      });
    }

    // Check if user exists (case-insensitive email check)
    const existingUser = await User.findOne({
      $or: [
        { email: String(email).toLowerCase().trim() },
        { phone: phone }
      ]
    });

    if (existingUser) {
      // Determine which field conflicts
      const emailConflict = existingUser.email?.toLowerCase() === email?.toLowerCase();
      const phoneConflict = existingUser.phone === phone;
      
      let conflictMessage = 'User with this ';
      if (emailConflict && phoneConflict) {
        conflictMessage += 'email and phone already exists';
      } else if (emailConflict) {
        conflictMessage += 'email already exists';
      } else {
        conflictMessage += 'phone number already exists';
      }
      
      return res.status(400).json({
        success: false,
        message: conflictMessage,
        conflicts: {
          email: emailConflict,
          phone: phoneConflict
        }
      });
    }

    // Hash password manually (NOT using middleware)
    const hashedPassword = await hashPassword(password);

    // Create user with already hashed password
    const user = await User.create({
      email: email.toLowerCase().trim(), // Normalize email
      phone: phone.trim(),
      password: hashedPassword, // Already hashed
      role
    });

    logger.debug('User created', { id: String(user._id) });

    let profile;

    // In authController.js, update the seeker creation part:
if (role === 'seeker') {
  profile = await ServiceSeeker.create({
    userId: user._id,
    name: profileData.name,
    gender: profileData.gender,
    address: {
      street: profileData.address || '', // This should be street address
      city: profileData.city || '',
      state: profileData.state || '',
      pinCode: profileData.pinCode || '',
    },
    profileImage: profileData.profileImage || 'default-avatar.png'
  });
} else if (role === 'provider') {
      // Geocode the address during initial registration
      let coordinates = { type: 'Point', coordinates: [0, 0] };
      
      if (profileData.street && profileData.city && profileData.state && profileData.pinCode) {
        try {
          const addressParts = {
            street: profileData.street,
            city: profileData.city,
            state: profileData.state,
            pinCode: profileData.pinCode
          };
          coordinates = await geocodingService.getCoordinatesFromAddress(addressParts);
          logger.debug('Geocoded coordinates during signup:', coordinates);
        } catch (geocodeError) {
          logger.warn('Geocoding failed during signup, using default coordinates', { error: geocodeError.message });
          // Continue with default coordinates - don't fail signup
        }
      } else {
        logger.warn('Incomplete address for geocoding during signup');
      }

      // Build provider data object
      const providerData = {
        userId: user._id,
        name: profileData.name,
        businessName: profileData.businessName,
        description: profileData.description,
        experienceYears: profileData.experienceYears || 0,
        businessAddress: {
          street: profileData.street,
          city: profileData.city,
          state: profileData.state,
          pinCode: profileData.pinCode,
          coordinates: coordinates
        },
        languages: profileData.languages || [],
        startingPrice: profileData.startingPrice,
        emergencyCharge: profileData.emergencyCharge || 0,
        extraChargeNote: profileData.extraChargeNote
      };

      // Handle service selection
      if (profileData.service) {
        providerData.service = {
          name: profileData.service.name || '',
          category: profileData.service.category || '',
          serviceId: profileData.service.serviceId || null
        };
      }

      // Handle subServices
      if (profileData.subServices && Array.isArray(profileData.subServices)) {
        providerData.subServices = profileData.subServices.map(sub => ({
          name: sub.name || sub,
          serviceId: sub.serviceId || null
        }));
      }

      // Handle custom service (when service not available in list)
      if (profileData.customService && profileData.customService.isCustom) {
        providerData.customService = {
          isCustom: true,
          customCategory: profileData.customService.customCategory || '',
          customSubServices: profileData.customService.customSubServices || []
        };

        // Create the custom service in the Service collection
        if (profileData.customService.customCategory) {
          try {
            // Check if service already exists
            let customServiceDoc = await Service.findOne({
              name: profileData.customService.customCategory,
              category: 'other'
            });

            if (!customServiceDoc) {
              customServiceDoc = await Service.create({
                name: profileData.customService.customCategory,
                category: 'other',
                description: `Custom service category: ${profileData.customService.customCategory}`,
                subServices: profileData.customService.customSubServices || []
              });
            }

            // Update provider's service reference
            providerData.service = {
              name: profileData.customService.customCategory,
              category: 'other',
              serviceId: customServiceDoc._id
            };

            logger.debug('Custom service created:', customServiceDoc._id);
          } catch (customServiceError) {
            logger.error('Error creating custom service', { error: customServiceError.message });
            // Continue without creating custom service - don't fail signup
          }
        }
      } else {
        providerData.customService = {
          isCustom: false,
          customCategory: '',
          customSubServices: []
        };
      }

      profile = await ServiceProvider.create(providerData);
      logger.debug('Provider profile created with service:', profile.service);
    }

    logger.debug('Profile created:', profile ? profile._id : 'none');

    // Generate tokens (refresh token is stored hashed)
    const { accessToken, refreshToken } = await issueRefreshToken(req, user);

    // Welcome mail (fire-and-forget; never blocks or fails registration)
    transactionalEmail.welcome({ userId: user._id, name: profileData.name, role: user.role });
    if (user.role === 'provider') {
      // New providers need verification: surface them in the admin bell (fire-and-forget)
      notifyAdmins({
        title: 'New provider registered',
        message: `${profileData.businessName || profileData.name || 'A provider'} signed up and will need verification.`,
        type: 'info',
        actionUrl: '/admin/verification',
        metadata: { kind: 'provider_signup', userId: user._id }
      });
    }

    // Set refresh token in cookie
    res.cookie('refreshToken', refreshToken, refreshCookieOptions());

    // Convert user to JSON (password already excluded by toJSON transform)
    const userResponse = user.toObject();

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      data: {
        user: userResponse,
        profile,
        accessToken,
        role: user.role
      }
    });

  } catch (error) {
    logger.error('Signup error', { name: error.name, code: error.code, error: error.message });

    let errorMessage = 'Server error during registration';
    let statusCode = 500;
    let fieldErrors;

    if (error.name === 'ValidationError') {
      errorMessage = Object.values(error.errors).map(err => err.message).join(', ');
      fieldErrors = Object.entries(error.errors).map(([field, e]) => ({ field, message: e.message }));
      statusCode = 400;
    } else if (error.code === 11000) {
      errorMessage = /phone/.test(error.message) ? 'Phone number already exists' : 'Email already exists';
      statusCode = 400;
    }

    res.status(statusCode).json({ success: false, message: errorMessage, ...(fieldErrors ? { errors: fieldErrors } : {}) });
  }
};

const login = async (req, res) => {
  try {
    const { email, password, role } = req.body;

    // Find user with password
    const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select('+password');

    if (!user) {
      await bcrypt.compare(String(password), DUMMY_HASH); // constant-ish timing
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    // Compare password using our method
    const isPasswordValid = await bcrypt.compare(String(password), user.password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    // If role is specified in request, verify user has that role
    if (role && user.role !== role) {
      return res.status(403).json({
        success: false,
        message: 'Access denied. Invalid role.'
      });
    }

    if (!user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'Account is deactivated'
      });
    }

    // Update last login (targeted update: does not re-validate / re-save the whole document)
    await User.updateOne({ _id: user._id }, { $set: { lastLogin: new Date() } });

    // Generate tokens (refresh token is stored hashed)
    const { accessToken, refreshToken } = await issueRefreshToken(req, user);

    // Set refresh token in cookie
    res.cookie('refreshToken', refreshToken, refreshCookieOptions());

    // Get profile based on role (skip for admin)
    let profile = null;
    if (user.role === 'seeker') {
      profile = await ServiceSeeker.findOne({ userId: user._id }).lean();
    } else if (user.role === 'provider') {
      profile = await ServiceProvider.findOne({ userId: user._id }).lean();
    }

    // Convert user to JSON (password excluded)
    const userResponse = user.toObject();

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        user: userResponse,
        profile,
        accessToken,
        role: user.role
      }
    });

  } catch (error) {
    logger.error('Login error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Server error during login',
    });
  }
};

const refreshToken = async (req, res) => {
  try {
    const presented = req.cookies?.refreshToken;

    if (!presented) {
      return res.status(401).json({ success: false, message: 'Refresh token required' });
    }

    const decoded = verifyRefreshToken(presented);
    if (!decoded) {
      return res.status(401).json({ success: false, message: 'Invalid refresh token' });
    }

    // Rotation with a short grace window. A used token document is kept (marked usedAt) so that:
    //  - a concurrent/retried refresh within REFRESH_GRACE_MS (two tabs, lost response) is re-issued
    //  - a reuse outside the window is theft -> every session of the user is revoked.
    const hashed = hashToken(presented);
    const tokenDoc = await Token.findOne({ userId: decoded.id, refreshToken: hashed });
    if (!tokenDoc) {
      // Signed correctly but unknown: logged out / sessions revoked / expired
      res.clearCookie('refreshToken', { ...refreshCookieOptions(), maxAge: undefined });
      return res.status(401).json({ success: false, message: 'Session expired. Please log in again.' });
    }

    let usedAt = tokenDoc.usedAt;
    if (!usedAt) {
      // Atomic claim: only one concurrent request wins
      const claimed = await Token.findOneAndUpdate(
        { _id: tokenDoc._id, usedAt: { $exists: false } },
        { $set: { usedAt: new Date() } },
        { new: true }
      );
      usedAt = claimed ? null : (await Token.findById(tokenDoc._id).select('usedAt').lean())?.usedAt;
    }
    if (usedAt && Date.now() - new Date(usedAt).getTime() > REFRESH_GRACE_MS) {
      await revokeUserSessions(decoded.id);
      res.clearCookie('refreshToken', { ...refreshCookieOptions(), maxAge: undefined });
      return res.status(401).json({ success: false, message: 'Refresh token reuse detected. Please log in again.' });
    }

    const user = await User.findById(decoded.id);
    if (!user || !user.isActive) {
      return res.status(401).json({ success: false, message: 'User not found or inactive' });
    }

    const { accessToken, refreshToken: newRefreshToken } = await issueRefreshToken(req, user);
    await Token.updateOne({ _id: tokenDoc._id }, { $set: { replacedBy: hashToken(newRefreshToken) } });

    // Logout-all / password change racing with this refresh: the version moved while we were
    // issuing, so discard what we just created instead of resurrecting the session.
    const latest = await User.findById(user._id).select('tokenVersion isActive').lean();
    if (!latest || latest.isActive === false || (latest.tokenVersion || 0) !== (user.tokenVersion || 0)) {
      await Token.deleteOne({ refreshToken: hashToken(newRefreshToken) });
      res.clearCookie('refreshToken', { ...refreshCookieOptions(), maxAge: undefined });
      return res.status(401).json({ success: false, message: 'Session expired. Please log in again.' });
    }

    res.cookie('refreshToken', newRefreshToken, refreshCookieOptions());

    res.json({
      success: true,
      message: 'Token refreshed successfully',
      data: { accessToken, role: user.role }
    });
  } catch (error) {
    logger.error('Refresh token error', { error: error.message });
    res.status(500).json({ success: false, message: 'Server error refreshing token' });
  }
};

/**
 * Logout from every device: delete all refresh tokens, bump tokenVersion (invalidates every
 * outstanding access token) and drop live sockets.
 * @route POST /api/auth/logout-all
 */
const logoutAll = async (req, res) => {
  try {
    await revokeUserSessions(req.user.id);
    res.clearCookie('refreshToken', { ...refreshCookieOptions(), maxAge: undefined });
    res.json({ success: true, message: 'Logged out from all devices' });
  } catch (error) {
    logger.error('Logout-all error:', { error: error.message });
    res.status(500).json({ success: false, message: 'Server error during logout' });
  }
};

const logout = async (req, res) => {
  try {
    const presented = req.cookies?.refreshToken;

    if (presented) {
      // Remove refresh token from database
      await Token.deleteOne({ refreshToken: hashToken(presented) });
    }

    // Clear cookie
    res.clearCookie('refreshToken', { ...refreshCookieOptions(), maxAge: undefined });

    res.json({
      success: true,
      message: 'Logged out successfully'
    });

  } catch (error) {
    logger.error('Logout error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Server error during logout'
    });
  }
};

// authController.js - Add this function if not exists
const getProfile = async (req, res) => {
  try {

    // Get user with fresh data
    const user = await User.findById(req.user.id).select('-password');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    let profile = null;

    // If user is provider, get provider profile
    if (user.role === 'provider') {
      profile = await ServiceProvider.findOne({ userId: user._id });

      if (!profile) {
        // Create a basic provider profile if it doesn't exist
        profile = await ServiceProvider.create({
          userId: user._id,
          name: user.name || 'Provider',
          businessName: user.name || 'My Business',
          businessAddress: {
            street: 'Not provided',
            city: 'Not provided', 
            state: 'Not provided',
            pinCode: '000000',
            coordinates: {
              type: 'Point',
              coordinates: [0, 0]
            }
          },
          startingPrice: 100,
          verificationStatus: 'pending',
          isVerified: false
        });
      }
    }

    // If user is seeker, get seeker profile
    if (user.role === 'seeker') {
      profile = await ServiceSeeker.findOne({ userId: user._id });

      if (!profile) {
        profile = await ServiceSeeker.create({
          userId: user._id,
          name: user.name || 'User',
          gender: 'other',
          address: {
            street: 'Not provided',
            city: 'Not provided',
            state: 'Not provided',
            pinCode: '000000'
          }
        });
      }
    }

    res.json({
      success: true,
      data: {
        user: {
          id: user._id,
          email: user.email,
          phone: user.phone,
          name: profile?.name || user.name,
          role: user.role,
          createdAt: user.createdAt
        },
        profile: profile || {}
      }
    });

  } catch (error) {
    logger.error('Get profile error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Failed to fetch profile',
    });
  }
};

// Only these fields may be changed through the generic profile endpoint.
// (Anything else - walletBalance, isVerified, userId, rating... - is silently dropped.)
const SEEKER_EDITABLE = ['name', 'gender', 'address', 'profileImage'];
const PROVIDER_EDITABLE = [
  'name', 'businessName', 'description', 'experienceYears', 'languages',
  'startingPrice', 'emergencyCharge', 'extraChargeNote'
];

const pick = (obj, keys) =>
  keys.reduce((acc, k) => (obj && obj[k] !== undefined ? { ...acc, [k]: obj[k] } : acc), {});

const updateProfile = async (req, res) => {
  try {
    const role = req.user.role;
    let updated = null;

    if (role === 'seeker') {
      updated = await ServiceSeeker.findOneAndUpdate(
        { userId: req.user.id },
        { $set: pick(req.body, SEEKER_EDITABLE) },
        { new: true, runValidators: true }
      );
    } else if (role === 'provider') {
      updated = await ServiceProvider.findOneAndUpdate(
        { userId: req.user.id },
        { $set: pick(req.body, PROVIDER_EDITABLE) },
        { new: true, runValidators: true }
      );
    } else {
      return res.status(403).json({ success: false, message: 'Not supported for this role' });
    }

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Profile not found' });
    }

    res.json({
      success: true,
      message: 'Profile updated successfully'
    });

  } catch (error) {
    logger.error('Update profile error', { error: error.message });
    const status = error.name === 'ValidationError' ? 400 : 500;
    res.status(status).json({
      success: false,
      message: status === 400 ? error.message : 'Server error updating profile'
    });
  }
};

const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user.id).select('+password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Verify current password
    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: 'Current password is incorrect'
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({ success: false, message: 'New password must be different from the current one' });
    }

    // Update password (the model has no pre-save hook, so hash here)
    user.password = await hashPassword(newPassword);
    await user.save();

    // Revoke every session (refresh tokens + access tokens via tokenVersion + sockets), then
    // start a fresh session for the caller so the current device stays signed in.
    await revokeUserSessions(user._id);
    const fresh = await User.findById(user._id).select('email role tokenVersion');
    const { accessToken, refreshToken: newRefreshToken } = await issueRefreshToken(req, fresh);
    res.cookie('refreshToken', newRefreshToken, refreshCookieOptions());

    res.json({
      success: true,
      message: 'Password changed successfully. Other sessions were signed out.',
      data: { accessToken }
    });

  } catch (error) {
    logger.error('Change password error:', { error: error.message });
    res.status(500).json({
      success: false,
      message: 'Server error changing password'
    });
  }
};

module.exports = {
  signup,
  login,
  refreshToken,
  logout,
  logoutAll,
  getProfile,
  updateProfile,
  changePassword,
  forgotPassword,
  resetPassword
};