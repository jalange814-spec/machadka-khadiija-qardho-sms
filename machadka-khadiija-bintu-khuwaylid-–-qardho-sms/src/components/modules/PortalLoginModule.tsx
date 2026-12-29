/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { ROLE_LABELS_SOMALI } from '../../utils/rbac';
import { isPlatformHost, PLATFORM_ICON } from '../../utils/siteBrand';
import { User, Eye, EyeOff, Building2, GraduationCap, AlertCircle, Phone, Shield, Loader2, Lock, ArrowRight, ShieldCheck } from 'lucide-react';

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
    `w-full h-[52px] pl-[54px] pr-12 text-[14px] font-medium rounded-2xl border-2 transition-all text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-hidden focus:border-[#00897B] focus:bg-white dark:focus:bg-slate-900 focus:shadow-[0_0_0_4px_rgba(0,137,123,0.12)] ${
      value
        ? 'bg-white border-[#BFE3DD] dark:bg-slate-800 dark:border-teal-800'
        : 'bg-[#F2F7F6] border-transparent dark:bg-slate-800/70 dark:border-slate-700'
    }`;
  const iconLeft =
    'absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xl bg-[#E6F6F4] dark:bg-teal-950/60 text-[#005A51] dark:text-teal-300 flex items-center justify-center pointer-events-none';
  const labelCls = 'flex items-baseline justify-between text-[12px] font-bold text-[#0F2A27] dark:text-slate-200 mb-2 ml-0.5';
  const labelEn = 'text-[10px] font-semibold tracking-wide uppercase text-slate-400';
  const year = new Date().getFullYear();
  const platform = isPlatformHost();

  return (
    <div className={`w-full max-w-[420px] mx-auto ${isModal ? '' : overPhoto ? 'py-2' : 'px-4 py-8'}`}>
      {/* Brand header (telefoonka) */}
      <div className={`login-rise flex flex-col items-center text-center mb-6 ${overPhoto ? 'lg:hidden' : ''}`}>
        {platform ? (
          <img src={PLATFORM_ICON} alt="Maamulka" className="w-[84px] h-[84px] rounded-[24px] mb-4 shadow-[0_14px_34px_-8px_rgba(0,0,0,0.6)]" />
        ) : (
        <div className="relative mb-4">
          <span className="absolute inset-0 rounded-full bg-[#FCA700]/40 blur-xl" />
          <div className="relative w-[84px] h-[84px] rounded-full bg-white ring-4 ring-[#FCA700] shadow-[0_12px_30px_-8px_rgba(0,0,0,0.6)] flex items-center justify-center overflow-hidden">
            {settings.logoUrl ? (
              <img src={settings.logoUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : (
              <GraduationCap className="w-9 h-9 text-[#005A51]" />
            )}
          </div>
        </div>
        )}
        <p className={`text-[11px] font-bold tracking-[0.25em] uppercase ${overPhoto ? 'text-[#FBB72C]' : 'text-[#B57400]'}`}>
          {platform ? 'Nidaamka Maamulka Dugsiyada' : 'Maamulka · School Management'}
        </p>
        <h1 className={`mt-1.5 text-[24px] font-extrabold leading-tight ${overPhoto ? 'text-white drop-shadow' : 'text-[#00463F] dark:text-teal-300'}`}>
          {platform ? (
            'Maamulka'
          ) : (
            <>
              Machadka Khadiija
              <span className={overPhoto ? 'text-[#FCA700]' : ''}> Bintu Khuwaylid</span>
            </>
          )}
        </h1>
        {!platform && <p dir="rtl" lang="ar" className={`mt-1 text-[14px] font-semibold ${overPhoto ? 'text-white/85' : 'text-slate-600 dark:text-slate-300'}`}>
          معهد خديجة بنت خويلد – قرطو
        </p>}
      </div>

      {/* Card */}
      <div
        className={`login-rise relative overflow-hidden ${
          overPhoto
            ? 'bg-white/[0.96] backdrop-blur-xl shadow-[0_30px_80px_-20px_rgba(0,0,0,0.75)] ring-1 ring-white/50'
            : 'bg-white shadow-[0_10px_40px_-12px_rgba(15,40,80,0.18)] border border-slate-100'
        } dark:bg-slate-900/95 dark:ring-slate-700 rounded-[28px] px-6 sm:px-8 pt-0 pb-7`}
        style={{ animationDelay: '120ms' }}
      >
        <div className="-mx-6 sm:-mx-8 mb-6 px-6 sm:px-8 py-5 bg-[#005A51] text-white relative overflow-hidden">
          <span className="absolute -right-10 -top-12 w-36 h-36 rounded-full bg-white/[0.07]" />
          <span className="absolute right-16 -bottom-14 w-24 h-24 rounded-full bg-[#FCA700]/20" />
          <h2 className="relative text-[19px] font-extrabold">Ku soo dhawoow</h2>
          <p className="relative mt-0.5 text-[12.5px] text-[#CDE9E5]">Gal akoonkaaga si aad u isticmaasho nidaamka.</p>
        </div>

        {loginTargetRole && (
          <div className="mb-4 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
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
          <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="font-medium">{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
          <div>
            <label htmlFor="login-id" className={labelCls}>
              Magaca isticmaalaha <span className={labelEn}>Username</span>
            </label>
            <div className="relative">
              <span className={iconLeft}>
                <User className="w-[18px] h-[18px]" />
              </span>
              <input
                id="login-id"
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
                placeholder="Username, email ama ID"
                className={inputCls(identifier)}
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-pw" className={labelCls}>
              Furaha sirta ah <span className={labelEn}>Password</span>
            </label>
            <div className="relative">
              <span className={iconLeft}>
                <Lock className="w-[18px] h-[18px]" />
              </span>
              <input
                id="login-pw"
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
                placeholder="••••••••"
                className={inputCls(password)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Qari furaha' : 'Muuji furaha'}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-500 hover:text-[#005A51] hover:bg-[#E6F6F4] dark:text-slate-400 dark:hover:text-teal-300 dark:hover:bg-slate-700"
              >
                {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="login-code" className={labelCls}>
              Koodhka dugsiga <span className={labelEn}>School code</span>
            </label>
            <div className="relative">
              <span className={iconLeft}>
                <Building2 className="w-[18px] h-[18px]" />
              </span>
              <input
                id="login-code"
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
                placeholder="Koodhka dugsiga"
                className={inputCls(schoolCode)}
              />
            </div>
          </div>

          <div className="flex justify-end -mt-1">
            <button
              type="button"
              onClick={() => setShowForgotHelp((v) => !v)}
              className="text-[12px] font-bold text-[#00897B] dark:text-teal-400 hover:underline"
            >
              Furaha ma ilowday?
            </button>
          </div>
          {showForgotHelp && (
            <div className="-mt-1 p-3 rounded-xl bg-[#F2F7F6] dark:bg-slate-800 border border-[#E3EDEB] dark:border-slate-700 text-[11.5px] text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <Phone className="w-3.5 h-3.5 text-[#005A51] dark:text-teal-400 shrink-0" />
              <span>{platform ? 'La xiriir maamulka dugsigaaga si furaha laguugu cusboonaysiiyo.' : `La xiriir xafiiska maamulka ee Machadka (${settings.phone}).`}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="group w-full h-[52px] mt-1 rounded-2xl bg-[#005A51] hover:bg-[#00463F] text-white font-extrabold text-[15px] shadow-[0_12px_24px_-10px_rgba(0,70,63,0.7)] transition-all active:scale-[0.98] flex items-center justify-center gap-2.5 disabled:opacity-75 cursor-pointer"
          >
            {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            <span>{isSubmitting ? 'Waa la galayaa…' : 'Gal (Sign In)'}</span>
            {!isSubmitting && (
              <span className="w-7 h-7 rounded-lg bg-[#FCA700] text-[#00463F] flex items-center justify-center transition-transform group-hover:translate-x-0.5">
                <ArrowRight className="w-4 h-4" />
              </span>
            )}
          </button>
          <p className="text-center text-[11.5px] text-slate-500 dark:text-slate-400">
            <a href="/privacy" className="underline hover:text-[#005A51] dark:hover:text-teal-400">
              Siyaasadda asturnaanta (Privacy Policy)
            </a>
          </p>
        </form>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0E9F6E]" />
          Xiriir ammaan ah · Xogtaadu waa sir
        </div>
      </div>

      {/* Footer + copyright */}
      <div className="login-rise mt-6 text-center space-y-1" style={{ animationDelay: '220ms' }}>
        <div className={`text-[11.5px] font-semibold ${overPhoto ? 'text-white/85' : 'text-slate-600 dark:text-slate-300'}`}>
          {platform ? 'Koodhka dugsiga waxaad ka heli kartaa maamulka dugsigaaga.' : settings.institutionName}
        </div>
        <div className={`text-[11px] ${overPhoto ? 'text-white/70' : 'text-slate-500 dark:text-slate-400'}`}>
          © {year} <span className={`font-bold ${overPhoto ? 'text-[#FCA700]' : 'text-[#B57400]'}`}>Khadar C/laahi Saalax</span> · Maamulka. Xuquuqda oo dhan way dhowran tahay.
        </div>
      </div>
      <style>{`
        @keyframes loginRise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        .login-rise { animation: loginRise .6s cubic-bezier(.22,1,.36,1) both; }
        @media (prefers-reduced-motion: reduce) { .login-rise { animation: none; } }
      `}</style>
    </div>
  );
};
