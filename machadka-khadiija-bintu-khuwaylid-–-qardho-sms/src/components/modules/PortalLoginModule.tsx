/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { ROLE_LABELS_SOMALI } from '../../utils/rbac';
import { User, Eye, EyeOff, Building2, GraduationCap, AlertCircle, Phone, Shield, Loader2 } from 'lucide-react';

interface PortalLoginModuleProps {
  onSuccess?: () => void;
  isModal?: boolean;
  /** Bogga login-ka oo sawirka machadka gadaal ka leh: qoraalka sare wuxuu noqonayaa cad */
  overPhoto?: boolean;
}

/**
 * Login page: icon tile + system title, then a "Welcome Back" card with
 * Username, Password and School Code (checked on the server).
 */
export const PortalLoginModule: React.FC<PortalLoginModuleProps> = ({ onSuccess, isModal = false, overPhoto = false }) => {
  const { settings, loginTargetRole, setLoginTargetRole, authenticateUser } = useApp();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setIdentifier('');
    setPassword('');
    setSchoolCode('');
  }, []);

  const clearCredentials = () => {
    setIdentifier('');
    setPassword('');
    setSchoolCode('');
    setShowPassword(false);
    try {
      localStorage.removeItem('machadka_sms_2026_auth_token');
      sessionStorage.removeItem('machadka_sms_2026_auth_token');
    } catch {
      // ignore storage errors
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!schoolCode.trim()) {
      setError('Fadlan geli School Code-ka.');
      return;
    }
    setIsSubmitting(true);
    const res = await authenticateUser(identifier.trim(), password, loginTargetRole || undefined, schoolCode.trim());
    setIsSubmitting(false);
    if (!res.success) {
      setError(res.message);
    } else {
      clearCredentials();
      if (onSuccess) onSuccess();
    }
  };

  const inputCls = (value: string) =>
    `w-full h-12 pl-4 pr-12 text-[14px] rounded-xl border transition-all text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#005A51]/25 focus:border-[#7FB3AD] ${
      value
        ? 'bg-[#E8F0FE] border-[#E8F0FE] dark:bg-slate-800 dark:border-slate-700'
        : 'bg-[#EEF2F8] border-[#EEF2F8] dark:bg-slate-800/70 dark:border-slate-700'
    }`;
  const iconRight =
    'absolute right-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-slate-500 dark:text-slate-400 pointer-events-none';
  const labelCls =
    'block text-[11px] font-bold tracking-[0.08em] uppercase text-slate-600 dark:text-slate-300 mb-2 ml-0.5';

  return (
    <div className={`w-full max-w-[400px] mx-auto ${isModal ? '' : overPhoto ? 'py-2' : 'px-4 py-8'}`}>
      {/* Brand header */}
      <div className={`flex flex-col items-center text-center mb-7 ${overPhoto ? 'lg:hidden' : ''}`}>
        <div className={`${overPhoto ? 'w-16 h-16 ring-2 ring-[#FCA700]/80' : 'w-14 h-14'} rounded-2xl bg-white dark:bg-slate-900 shadow-[0_6px_20px_-6px_rgba(15,40,80,0.25)] flex items-center justify-center mb-4 overflow-hidden`}>
          {settings.logoUrl ? (
            <img src={settings.logoUrl} alt="" referrerPolicy="no-referrer" className="w-10 h-10 object-contain" />
          ) : (
            <GraduationCap className="w-7 h-7 text-[#005A51] dark:text-teal-400" />
          )}
        </div>
        <h1 className={`text-[22px] sm:text-[24px] font-semibold leading-tight ${overPhoto ? 'text-white drop-shadow' : 'text-[#00463F] dark:text-teal-300'}`}>
          School Management System
        </h1>
        <p className={`mt-2 text-[10px] sm:text-[11px] font-bold tracking-[0.14em] uppercase ${overPhoto ? 'text-[#FBB72C]' : 'text-slate-500 dark:text-slate-400'}`}>
          Secure portal for school administration &amp; finance
        </p>
      </div>

      {/* Card */}
      <div className={`${overPhoto ? 'bg-white/[0.97] backdrop-blur-xl shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)] ring-1 ring-white/40 border-t-4 border-t-[#FCA700]' : 'bg-white shadow-[0_10px_40px_-12px_rgba(15,40,80,0.18)]'} dark:bg-slate-900/95 rounded-2xl border border-slate-100 dark:border-slate-800 px-6 sm:px-7 pt-7 pb-8`}>
        <h2 className="text-[18px] font-semibold text-slate-900 dark:text-white">Ku soo dhawoow Machadka Khadiija</h2>
        <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">
          Sign in with your credentials to access the dashboard.
        </p>

        {loginTargetRole && (
          <div className="mt-4 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
            <span className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-amber-600 shrink-0" />
              Doorka: <strong>{ROLE_LABELS_SOMALI[loginTargetRole]}</strong>
            </span>
            <button type="button" onClick={() => setLoginTargetRole(null)} className="font-bold underline">
              Beddel
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="font-medium">{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} autoComplete="off" className="mt-6 space-y-5">
          <div>
            <label className={labelCls}>Username</label>
            <div className="relative">
              <input
                type="text"
                name="portal_login_identifier"
                autoComplete="off"
                readOnly
                onFocus={(e) => e.currentTarget.removeAttribute('readonly')}
                onPointerDown={(e) => e.currentTarget.removeAttribute('readonly')}
                required
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Username, email or ID"
                className={inputCls(identifier)}
              />
              <User className={iconRight} />
            </div>
          </div>

          <div>
            <label className={labelCls}>Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                name="portal_login_secret"
                autoComplete="new-password"
                readOnly
                onFocus={(e) => e.currentTarget.removeAttribute('readonly')}
                onPointerDown={(e) => e.currentTarget.removeAttribute('readonly')}
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Password"
                className={inputCls(password)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
              >
                {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
              </button>
            </div>
          </div>

          <div>
            <label className={labelCls}>School Code</label>
            <div className="relative">
              <input
                type="text"
                inputMode="numeric"
                name="portal_school_code"
                autoComplete="off"
                required
                value={schoolCode}
                onChange={(e) => {
                  setSchoolCode(e.target.value.replace(/\s/g, ''));
                  if (error) setError(null);
                }}
                placeholder="School code"
                className={inputCls(schoolCode)}
              />
              <Building2 className={iconRight} />
            </div>
          </div>

          <div className="flex justify-end -mt-2">
            <button
              type="button"
              onClick={() => setShowForgotHelp((v) => !v)}
              className="text-[12px] font-semibold text-[#005A51] dark:text-teal-400 hover:underline"
            >
              Forgot password?
            </button>
          </div>
          {showForgotHelp && (
            <div className="-mt-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <Phone className="w-3.5 h-3.5 text-[#005A51] dark:text-teal-400 shrink-0" />
              <span>La xiriir xafiiska maamulka ee Machadka ({settings.phone}).</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-12 mt-1 rounded-xl bg-gradient-to-r from-[#00463F] to-[#007A6E] hover:from-[#003A34] hover:to-[#006A60] text-white font-bold text-[14px] shadow-[0_10px_22px_-8px_rgba(0,70,63,0.6)] transition-all flex items-center justify-center gap-2 disabled:opacity-75 cursor-pointer"
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{isSubmitting ? 'Signing in…' : 'Sign In'}</span>
          </button>
        </form>
      </div>

      {/* Footer */}
      <div className="mt-6 text-center text-[12px] text-slate-500 dark:text-slate-400">
        <div className={`text-[11px] font-semibold ${overPhoto ? 'text-white/85' : 'text-slate-600 dark:text-slate-300'}`}>{settings.institutionName}</div>
      </div>
    </div>
  );
};
