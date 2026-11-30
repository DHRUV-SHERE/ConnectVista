"use client";
import Spinner from '../components/ui/Spinner';
import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

const ProtectedRoute = ({ children, allowedRoles = [], checkVerification = false }) => {
  const { isAuthenticated, user, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-brand">
        <Spinner size="lg" label="Loading your account" />
      </div>
    );
  }

  if (!isAuthenticated) {
    // Redirect to login if not authenticated
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Check role authorization
  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  // Check provider verification status - BUT only for service provider routes
  // Don't check verification for the verification page itself
  if (checkVerification && user.role === 'provider' && location.pathname !== '/service-provider/verify') {
    if (!profile?.isVerified) {
      // Redirect to verification page if not verified
      return <Navigate to="/service-provider/verify" replace />;
    }
  }

  // Special verification page access logic
  if (location.pathname === '/service-provider/verify') {
    if (profile?.isVerified) {
      // Redirect to dashboard if already verified
      return <Navigate to="/service-provider/dashboard" replace />;
    }
  }

  return children;
};

export default ProtectedRoute;