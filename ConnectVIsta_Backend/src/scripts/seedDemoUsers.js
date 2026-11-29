/**
 * Idempotent demo-account seeder (matches the credentials documented in the README).
 *
 *   npm run seed:demo
 *
 * - Safe to run repeatedly: uses upserts with $setOnInsert, never overwrites existing data
 *   (an existing demo user keeps its current password/profile).
 * - Refuses to run when NODE_ENV=production unless ALLOW_SEED=true (demo password is "123").
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const User = require('../models/User');
const ServiceSeeker = require('../models/ServiceSeeker');
const ServiceProvider = require('../models/ServiceProvider');

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || '123';

const run = async () => {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED !== 'true') {
    console.error('Refusing to seed demo accounts in production. Set ALLOW_SEED=true to override.');
    process.exit(1);
  }
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is not set');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGODB_URI);
  const hash = await bcrypt.hash(DEMO_PASSWORD, 12);

  const upsertUser = async (email, phone, role) => {
    await User.updateOne(
      { email },
      { $setOnInsert: { email, phone, password: hash, role, isActive: true, isEmailVerified: true } },
      { upsert: true }
    );
    return User.findOne({ email }).select('_id');
  };

  const admin = await upsertUser('admin@example.com', '9999999999', 'admin');
  const seekerUser = await upsertUser('seeker@example.com', '9999999998', 'seeker');
  const providerUser = await upsertUser('provider@example.com', '9999999997', 'provider');

  await ServiceSeeker.updateOne(
    { userId: seekerUser._id },
    {
      $setOnInsert: {
        userId: seekerUser._id,
        name: 'Demo Seeker',
        gender: 'other',
        address: { street: '12 MG Road', city: 'Ahmedabad', state: 'Gujarat', pinCode: '380001' }
      }
    },
    { upsert: true }
  );

  await ServiceProvider.updateOne(
    { userId: providerUser._id },
    {
      $setOnInsert: {
        userId: providerUser._id,
        name: 'Demo Provider',
        businessName: 'Demo Home Services',
        description: 'Demo provider account for showcasing ConnectVista.',
        experienceYears: 5,
        businessAddress: {
          street: '45 CG Road',
          city: 'Ahmedabad',
          state: 'Gujarat',
          pinCode: '380009',
          coordinates: { type: 'Point', coordinates: [72.5714, 23.0225] }
        },
        languages: ['English', 'Hindi', 'Gujarati'],
        startingPrice: 200,
        isVerified: true,
        verificationStatus: 'approved'
      }
    },
    { upsert: true }
  );

  console.log('Demo accounts ready (admin, seeker, provider @example.com). Admin id:', String(admin._id));
  await mongoose.disconnect();
};

run().catch(async (err) => {
  console.error('Seeding failed:', err.message);
  try {
    await mongoose.disconnect();
  } catch (_) {
    /* ignore */
  }
  process.exit(1);
});
