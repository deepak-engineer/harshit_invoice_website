import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { z } from 'zod';
import { Eye, EyeOff, Lock, User, Mail, RefreshCcw, ArrowLeft, ShieldCheck } from 'lucide-react';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { TextInput } from '@astryxdesign/core/TextInput';
import { InputGroup } from '@astryxdesign/core/InputGroup';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { v1Api, ensureCsrfToken, extractApiError } from '../utils/api';
import CronsLogo from '../components/CronsLogo';
import ShootingStars from '../components/ShootingStars';

type LoginRole = 'employee' | 'admin';

const OtpRequestResponseSchema = z.object({
  requires_otp: z.boolean().optional(),
  message: z.string().optional(),
});

const AdminLoginResponseSchema = z.object({
  role: z.string().optional(),
  is_super_admin: z.boolean().optional(),
  must_change_password: z.boolean().optional(),
});

const OtpVerifyResponseSchema = z.object({
  authenticated: z.boolean().optional(),
});

const Login: React.FC = () => {
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showOtpScreen, setShowOtpScreen] = useState<boolean>(false);
  const [otp, setOtp] = useState<string>('');
  const [otpEmail, setOtpEmail] = useState<string>('');
  const [isResending, setIsResending] = useState<boolean>(false);

  const forceChangeFromQuery =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('forcePasswordChange') === '1';

  const [mustChangePassword, setMustChangePassword] = useState<boolean>(forceChangeFromQuery);
  const [currentPasswordInput, setCurrentPasswordInput] = useState<string>('');
  const [newPasswordInput, setNewPasswordInput] = useState<string>('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState<string>('');

  const [role, setRole] = useState<LoginRole>(forceChangeFromQuery ? 'admin' : 'employee');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [success, setSuccess] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const navigate = useNavigate();

  useEffect(() => {
    ensureCsrfToken().catch(() => {});
  }, []);

  const handleRoleChange = (nextRole: string): void => {
    if (nextRole !== 'employee' && nextRole !== 'admin') return;
    setRole(nextRole);
    setError('');
    setSuccess('');
  };

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setIsLoading(true);

    try {
      if (role === 'employee') {
        const normalizedEmail = username.trim().toLowerCase();
        const res = await v1Api.post<unknown>('/auth/otp/request', { email: normalizedEmail });
        const parsed = OtpRequestResponseSchema.safeParse(res.data);
        if (parsed.success && parsed.data.requires_otp) {
          setOtpEmail(normalizedEmail);
          setSuccess(parsed.data.message || '');
          setShowOtpScreen(true);
        }
      } else {
        const res = await v1Api.post<unknown>('/auth/login', {
          username: username.trim(),
          password,
          platform: 'web',
        });
        const parsed = AdminLoginResponseSchema.safeParse(res.data);
        if (parsed.success && parsed.data.role === 'admin') {
          if (parsed.data.is_super_admin) localStorage.setItem('is_super_admin', 'true');
          else localStorage.setItem('is_super_admin', 'false');

          if (parsed.data.must_change_password) {
            setCurrentPasswordInput(password);
            setMustChangePassword(true);
            setSuccess('Please replace your temporary password before continuing.');
            return;
          }
          navigate('/admin/dashboard');
        }
      }
    } catch (err) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 429) {
        setError(extractApiError(err, 'Too many failed attempts. Please try again later.'));
      } else if (status === 403) {
        setError(extractApiError(err, 'Account is inactive.'));
      } else {
        setError(extractApiError(err, 'Invalid credentials.'));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleForcePasswordChange = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (newPasswordInput.length < 10) {
      setError('New password must be at least 10 characters long.');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setError('New password and confirmation do not match.');
      return;
    }

    setIsLoading(true);
    try {
      await v1Api.post('/auth/change-password', {
        current_password: currentPasswordInput,
        new_password: newPasswordInput,
      });
      setMustChangePassword(false);
      navigate('/admin/dashboard');
    } catch (err) {
      setError(extractApiError(err, 'Failed to update password.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setIsLoading(true);
    try {
      const res = await v1Api.post<unknown>('/auth/otp/verify', {
        email: otpEmail,
        otp: otp.trim(),
        platform: 'web',
      });
      const parsed = OtpVerifyResponseSchema.safeParse(res.data);
      if (parsed.success && parsed.data.authenticated) {
        setSuccess('Login successful!');
        setTimeout(() => {
          navigate('/employee/dashboard');
        }, 700);
      }
    } catch (err) {
      setError(extractApiError(err, 'Verification failed'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendOtp = async (): Promise<void> => {
    setError('');
    setSuccess('');
    setIsResending(true);
    try {
      const res = await v1Api.post<unknown>('/auth/otp/request', { email: otpEmail });
      const parsed = OtpRequestResponseSchema.safeParse(res.data);
      setSuccess((parsed.success && parsed.data.message) || 'OTP resent.');
    } catch (err) {
      setError(extractApiError(err, 'Failed to resend OTP'));
    } finally {
      setIsResending(false);
    }
  };

  return (
    <Theme theme={neutralTheme} mode="dark">
      <div
        data-theme="dark"
        data-astryx-theme="neutral"
        className="dark relative min-h-screen overflow-hidden bg-[#09090B] text-zinc-50 flex flex-col items-center justify-center p-4 sm:p-6"
      >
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

        <ShootingStars variant="white-mini" />

        <div className="relative z-10 w-full max-w-[408px]">
          <div className="rounded-2xl border border-white/12 bg-zinc-900/80 backdrop-blur-2xl shadow-[0_24px_80px_-20px_rgba(0,0,0,0.92)] ring-1 ring-white/5 overflow-hidden">
            <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-white/30 to-transparent" />
            <div className="p-6 sm:p-8">
              <div className="text-center mb-6">
                <div className="flex justify-center mb-4">
                  <CronsLogo mode="dark" className="w-40 sm:w-44 h-auto opacity-95" />
                </div>

                <div className="inline-flex items-center gap-2 mb-2.5">
                  <Badge
                    variant="purple"
                    label="CRONS WORKSPACE"
                    icon={<ShieldCheck className="w-3 h-3" />}
                  />
                </div>

                <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white">
                  {mustChangePassword
                    ? 'Set New Password'
                    : showOtpScreen
                      ? 'Verify Login'
                      : 'Welcome Back'}
                </h1>
                <p className="text-xs sm:text-sm text-zinc-400 mt-1">
                  {mustChangePassword
                    ? 'Your temporary password must be replaced before accessing the portal'
                    : showOtpScreen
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

              {!showOtpScreen && !mustChangePassword && (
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

              {mustChangePassword ? (
                <form onSubmit={handleForcePasswordChange} className="space-y-4">
                  <TextInput
                    type="password"
                    label="Current Temporary Password"
                    value={currentPasswordInput}
                    onChange={(val) => setCurrentPasswordInput(val)}
                    placeholder="Enter temporary password"
                    startIcon={<Lock className="w-4 h-4" />}
                    size="lg"
                    width="100%"
                    isRequired
                    autoComplete="current-password"
                  />
                  <TextInput
                    type="password"
                    label="New Password (min 10 chars)"
                    value={newPasswordInput}
                    onChange={(val) => setNewPasswordInput(val)}
                    placeholder="Choose a strong password"
                    startIcon={<Lock className="w-4 h-4" />}
                    size="lg"
                    width="100%"
                    isRequired
                    autoComplete="new-password"
                  />
                  <TextInput
                    type="password"
                    label="Confirm New Password"
                    value={confirmPasswordInput}
                    onChange={(val) => setConfirmPasswordInput(val)}
                    placeholder="Re-enter new password"
                    startIcon={<Lock className="w-4 h-4" />}
                    size="lg"
                    width="100%"
                    isRequired
                    autoComplete="new-password"
                  />
                  <div className="pt-1 flex gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="lg"
                      label="Cancel"
                      onClick={() => {
                        setMustChangePassword(false);
                        setError('');
                        setSuccess('');
                      }}
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      width="100%"
                      label={isLoading ? 'Updating...' : 'Update Password'}
                      isLoading={isLoading}
                    />
                  </div>
                </form>
              ) : showOtpScreen ? (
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
            </div>
          </div>
        </div>
      </div>
    </Theme>
  );
};

export default Login;
