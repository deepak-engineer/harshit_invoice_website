import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, User, Mail, Camera, RefreshCcw, ArrowLeft, ShieldCheck } from 'lucide-react';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { TextInput } from '@astryxdesign/core/TextInput';
import { InputGroup } from '@astryxdesign/core/InputGroup';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout';
import api from '../utils/api';
import CronsLogo from '../components/CronsLogo';
import ShootingStars from '../components/ShootingStars';

const Login = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showOtpScreen, setShowOtpScreen] = useState(false);
  const [otp, setOtp] = useState('');
  const [tempUserId, setTempUserId] = useState(null);
  const [isResending, setIsResending] = useState(false);

  const [role, setRole] = useState('employee');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Optional photo capture state preserved cleanly
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [facingMode, setFacingMode] = useState('user');
  const videoRef = useRef(null);
  const [stream, setStream] = useState(null);
  const [cameraStatus, setCameraStatus] = useState('');
  const [isProcessingFace, setIsProcessingFace] = useState(false);

  const navigate = useNavigate();

  const handleRoleChange = (nextRole) => {
    setRole(nextRole);
    setError('');
    setSuccess('');
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setIsLoading(true);

    try {
      if (role === 'employee') {
        const res = await api.post('/send-login-otp', { email: username });
        if (res.data.requires_otp) {
          setTempUserId(res.data.emp_id);
          setSuccess(res.data.message);
          setShowOtpScreen(true);
        }
      } else {
        const res = await api.post('/login', { username, password, role });
        if (res.data.role === 'admin') {
          if (res.data.is_super_admin) localStorage.setItem('is_super_admin', 'true');
          else localStorage.setItem('is_super_admin', 'false');
          navigate('/admin/dashboard');
        }
      }
    } catch (err) {
      if (err.response?.status === 429) {
        setError('Too many failed attempts. Please try again in 15 minutes.');
      } else if (err.response?.status === 403) {
        setError(err.response?.data?.error || 'Account is inactive.');
      } else {
        setError(err.response?.data?.error || 'Invalid credentials or email not found.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setIsLoading(true);
    try {
      const res = await api.post('/verify-login-otp', { emp_id: tempUserId, otp });
      if (res.data.success) {
        setSuccess('Login successful!');
        setTimeout(() => {
          navigate('/employee/dashboard');
        }, 700);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Verification failed');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setError('');
    setSuccess('');
    setIsResending(true);
    try {
      const res = await api.post('/resend-email-otp', { emp_id: tempUserId });
      setSuccess(res.data.message);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to resend OTP');
    } finally {
      setIsResending(false);
    }
  };

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
    setShowCamera(false);
  };

  const startCamera = async (mode = 'user') => {
    setFacingMode(mode);
    setShowPhotoModal(false);
    setShowCamera(true);
    setCameraStatus('Initializing camera...');
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: mode } });
      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
      setCameraStatus('Position yourself clearly in the frame');
    } catch (err) {
      console.error(err);
      setCameraStatus('Failed to access camera.');
    }
  };

  const switchCamera = async () => {
    const newMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(newMode);
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
    }
    setCameraStatus('Switching camera...');
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: newMode } });
      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
      setCameraStatus('Position yourself clearly in the frame');
    } catch (err) {
      console.error(err);
      setCameraStatus('Failed to switch camera.');
    }
  };

  const captureFace = async () => {
    if (!videoRef.current) return;
    setIsProcessingFace(true);
    setCameraStatus('Capturing photo...');
    try {
      const canvas = document.createElement('canvas');
      canvas.width = videoRef.current.videoWidth;
      canvas.height = videoRef.current.videoHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(videoRef.current, 0, 0);
      stopCamera();
    } catch (err) {
      console.error(err);
      setCameraStatus('Error occurred during capture.');
    } finally {
      setIsProcessingFace(false);
    }
  };

  return (
    <Theme theme={neutralTheme} mode="dark">
      <div
        data-theme="dark"
        data-astryx-theme="neutral"
        className="dark relative min-h-screen overflow-hidden bg-[#09090B] text-zinc-50 flex flex-col items-center justify-center p-4 sm:p-6"
      >
        {/* Architectural Obsidian Backdrop + Glow */}
        <div
          className="pointer-events-none fixed inset-0 bg-arch-grid opacity-55"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            background:
              'radial-gradient(circle at 20% 15%, rgba(149, 100, 221, 0.14) 0%, transparent 45%), radial-gradient(circle at 80% 85%, rgba(62, 15, 141, 0.18) 0%, transparent 50%), radial-gradient(ellipse at 50% 0%, rgba(255, 255, 255, 0.05) 0%, transparent 60%)',
          }}
          aria-hidden="true"
        />

        {/* Diagonal White Glowing Shooting Stars (Left-Top -> Right-Bottom) */}
        <ShootingStars variant="white-mini" />

        {/* Centered Glassmorphic Card */}
        <div className="relative z-10 w-full max-w-[440px]">
          <div className="rounded-3xl border border-white/12 bg-zinc-900/75 backdrop-blur-2xl shadow-[0_28px_90px_-20px_rgba(0,0,0,0.9)] overflow-hidden">
            <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-white/30 to-transparent" />
            <div className="p-7 sm:p-10">
              {/* Transparent Brand Header */}
              <div className="text-center mb-7">
                <div className="flex justify-center mb-5">
                  <CronsLogo mode="dark" className="h-14 sm:h-16 w-auto" />
                </div>

                <div className="inline-flex items-center gap-2 mb-3">
                  <Badge
                    variant="purple"
                    label="CRONS WORKSPACE"
                    icon={<ShieldCheck className="w-3.5 h-3.5" />}
                  />
                </div>

                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  {showOtpScreen ? 'Verify Login' : 'Welcome Back'}
                </h1>
                <p className="text-sm text-zinc-400 mt-1.5">
                  {showOtpScreen
                    ? 'Enter the 6-digit verification code sent to your email'
                    : 'Sign in to manage invoices, sites & attendance'}
                </p>
              </div>

              {error && (
                <div className="mb-5">
                  <Banner status="error" title={error} collapsible={false} />
                </div>
              )}

              {success && (
                <div className="mb-5">
                  <Banner status="success" title={success} collapsible={false} />
                </div>
              )}

              {!showOtpScreen && (
                <div className="mb-6">
                  <SegmentedControl
                    value={role}
                    onChange={handleRoleChange}
                    label="Login role"
                    size="lg"
                    layout="fill"
                  >
                    <SegmentedControlItem value="employee" label="EMPLOYEE" />
                    <SegmentedControlItem value="admin" label="ADMIN" />
                  </SegmentedControl>
                </div>
              )}

              {showOtpScreen ? (
                <form onSubmit={handleVerifyOtp} className="space-y-5">
                  <TextInput
                    label="Verification Code"
                    value={otp}
                    onChange={(val) => setOtp(val)}
                    placeholder="000000"
                    startIcon={<Lock className="w-4 h-4" />}
                    size="lg"
                    width="100%"
                    isRequired
                    inputMode="numeric"
                    autoComplete="one-time-code"
                  />

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    width="100%"
                    label={isLoading ? 'Verifying...' : 'Verify Email'}
                    isLoading={isLoading}
                  />

                  <div className="flex items-center justify-between pt-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      icon={<ArrowLeft className="w-4 h-4" />}
                      label="Change Email"
                      onClick={() => {
                        setShowOtpScreen(false);
                        setOtp('');
                        setError('');
                        setSuccess('');
                      }}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      icon={<RefreshCcw className="w-3.5 h-3.5" />}
                      label={isResending ? 'Sending...' : 'Resend Code'}
                      isLoading={isResending}
                      onClick={handleResendOtp}
                    />
                  </div>
                </form>
              ) : (
                <form onSubmit={handleLogin} className="space-y-5">
                  <TextInput
                    type={role === 'employee' ? 'email' : 'text'}
                    label={role === 'employee' ? 'Email Address' : 'Username'}
                    value={username}
                    onChange={(val) => setUsername(val)}
                    placeholder={role === 'employee' ? 'name@company.com' : 'Enter username'}
                    startIcon={
                      role === 'employee' ? (
                        <Mail className="w-4 h-4" />
                      ) : (
                        <User className="w-4 h-4" />
                      )
                    }
                    size="lg"
                    width="100%"
                    isRequired
                    autoComplete={role === 'employee' ? 'email' : 'username'}
                  />

                  {role === 'admin' && (
                    <div>
                      <InputGroup label="Password" size="lg" isRequired>
                        <TextInput
                          type={showPassword ? 'text' : 'password'}
                          label="Password"
                          isLabelHidden
                          value={password}
                          onChange={(val) => setPassword(val)}
                          placeholder="Enter password"
                          startIcon={<Lock className="w-4 h-4" />}
                          width="100%"
                          isRequired
                          autoComplete="current-password"
                        />
                        <IconButton
                          type="button"
                          variant="secondary"
                          label={showPassword ? 'Hide password' : 'Show password'}
                          icon={
                            showPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )
                          }
                          onClick={() => setShowPassword((prev) => !prev)}
                        />
                      </InputGroup>
                    </div>
                  )}

                  <div className="pt-1">
                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      width="100%"
                      label={
                        isLoading
                          ? role === 'employee'
                            ? 'Sending OTP...'
                            : 'Signing in...'
                          : role === 'employee'
                            ? 'Send OTP'
                            : 'Sign In'
                      }
                      isLoading={isLoading}
                    />
                  </div>
                </form>
              )}

              <div className="mt-7 pt-5 border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-zinc-500">
                <span>PORTAL // SECURE AUTH</span>
                <span className="text-zinc-400">
                  {role === 'employee' ? 'OTP VERIFIED' : 'ADMIN ACCESS'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Photo Selection Dialog */}
        <Dialog
          isOpen={showPhotoModal}
          onOpenChange={(open) => setShowPhotoModal(open)}
          width={380}
        >
          <Layout
            header={
              <DialogHeader
                title="Choose Photo Source"
                onOpenChange={(open) => setShowPhotoModal(open)}
              />
            }
            content={
              <LayoutContent>
                <div className="space-y-3 py-2">
                  <Button
                    type="button"
                    variant="primary"
                    width="100%"
                    icon={<Camera className="w-4 h-4" />}
                    label="Live Camera"
                    onClick={() => startCamera('user')}
                  />
                </div>
              </LayoutContent>
            }
            footer={
              <LayoutFooter hasDivider>
                <Button
                  type="button"
                  variant="ghost"
                  label="Cancel"
                  onClick={() => setShowPhotoModal(false)}
                />
              </LayoutFooter>
            }
          />
        </Dialog>

        {/* Live Camera Dialog */}
        <Dialog
          isOpen={showCamera}
          onOpenChange={(open) => {
            if (!open) stopCamera();
          }}
          width={440}
        >
          <Layout
            header={
              <DialogHeader
                title="Face Registration"
                onOpenChange={(open) => {
                  if (!open) stopCamera();
                }}
                endContent={
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={<RefreshCcw className="w-3.5 h-3.5" />}
                    label="Switch"
                    onClick={switchCamera}
                  />
                }
              />
            }
            content={
              <LayoutContent>
                <div className="space-y-4 py-2 text-center">
                  <div className="rounded-xl overflow-hidden bg-black">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-60 object-cover"
                    />
                  </div>
                  <p className="text-xs font-mono text-zinc-400">{cameraStatus}</p>
                </div>
              </LayoutContent>
            }
            footer={
              <LayoutFooter hasDivider>
                <Button
                  type="button"
                  variant="primary"
                  width="100%"
                  icon={<Camera className="w-4 h-4" />}
                  label={isProcessingFace ? 'Capturing...' : 'Capture Photo'}
                  isLoading={isProcessingFace}
                  isDisabled={!stream}
                  onClick={captureFace}
                />
              </LayoutFooter>
            }
          />
        </Dialog>
      </div>
    </Theme>
  );
};

export default Login;
