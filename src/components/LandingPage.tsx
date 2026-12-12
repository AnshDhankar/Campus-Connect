import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Building, Landmark, Users, Lock, Mail, Eye, EyeOff, 
  Check, User, ArrowRight, GraduationCap, ShieldCheck,
  Sparkles, AlertCircle, CheckCircle2, X
} from 'lucide-react';
import { Department } from '../types';
import { apiFetch } from '../utils/csrf';
import InstitutionLogo from './InstitutionLogo';

interface LandingPageProps {
  onOpenAuth: (role?: 'student' | 'department' | 'admin') => void;
  departments: Department[];
  isDarkMode: boolean;
  onSuccess?: (userData: any, token: string) => void;
  initialTab?: 'login' | 'forgot';
}

interface Institution {
  id: string;
  name: string;
  type: string;
  city: string;
  country: string;
  website: string;
  logo?: string;
}

export default function LandingPage({ onSuccess, departments, isDarkMode, onOpenAuth, initialTab = 'login' }: LandingPageProps) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'login' | 'forgot'>(initialTab);
  const [deleteSuccessMsg, setDeleteSuccessMsg] = useState('');

  useEffect(() => {
    const msg = localStorage.getItem('cc_delete_success');
    if (msg) {
      setDeleteSuccessMsg(msg);
      localStorage.removeItem('cc_delete_success');
    }
  }, []);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  
  // Selected Institution
  const [selectedInst, setSelectedInst] = useState<Institution | null>(null);
  const [selectedInstId, setSelectedInstId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Login State
  const [loginRole, setLoginRole] = useState<'student' | 'department' | 'admin'>('student');
  const [adminInstitutionId, setAdminInstitutionId] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  // Forgot Password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState(false);
  const [forgotMessage, setForgotMessage] = useState('');
  const [simulatedEmail, setSimulatedEmail] = useState<any>(null);

  const [forgotStep, setForgotStep] = useState<'email' | 'otp' | 'password'>('email');
  const [otpCode, setOtpCode] = useState('');
  const [otpCountdown, setOtpCountdown] = useState(0);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isTestingMode, setIsTestingMode] = useState(false);
  const [deliveredTo, setDeliveredTo] = useState('');

  useEffect(() => {
    let timer: any;
    if (otpCountdown > 0) {
      timer = setTimeout(() => {
        setOtpCountdown(prev => prev - 1);
      }, 1000);
    }
    return () => clearTimeout(timer);
  }, [otpCountdown]);

  // Registered Institutions
  const [institutions, setInstitutions] = useState<Institution[]>([]);

  useEffect(() => {
    fetchInstitutions();
  }, []);

  const fetchInstitutions = async () => {
    try {
      const res = await fetch('/api/institutions');
      const contentType = res.headers.get('content-type');
      if (res.ok && contentType && contentType.includes('application/json')) {
        const data = await res.json();
        setInstitutions(data);
        if (data.length > 0) {
          // Do not pre-select selectedInstId so the autocomplete select starts empty and the button is disabled initially
          setSelectedInstId('');
        }
      } else if (!res.ok && contentType && contentType.includes('application/json')) {
        const errData = await res.json().catch(() => null);
        if (errData?.isDatabaseUnavailable) {
          console.warn('[LandingPage] Database unavailable while loading institutions:', errData.error);
        }
      }
    } catch (err) {
      console.warn('Deferred institution retrieval:', (err as any)?.message || err);
    }
  };

  // Auto-fill test credentials helper
  const handleAutoFill = async (role: 'student' | 'department' | 'admin') => {
    setLoginRole(role);
    setLoginError('');
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginRole === 'admin' && !adminInstitutionId.trim()) {
      setLoginError('Please enter your Institution ID along with your Admin credentials.');
      return;
    }
    if (!username.trim() || !password) {
      setLoginError('Please submit all login fields.');
      return;
    }

    setLoginLoading(true);
    setLoginError('');

    try {
      const activeInstId =
        loginRole === 'admin'
          ? adminInstitutionId.trim()
          : (selectedInst?.id || institutions[0]?.id || 'default');
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password, institutionId: activeInstId, role: loginRole })
      });

      const contentType = res.headers.get('content-type') || '';
      let data: any = null;
      if (contentType.includes('application/json')) {
        data = await res.json();
      } else {
        const text = await res.text();
        console.warn('[CLIENT LOGIN] Unexpected non-JSON response:', text.slice(0, 300));
        throw new Error(text || `Authentication service returned HTTP ${res.status}. Please refresh and try again.`);
      }

      if (!res.ok) {
        throw new Error(data.error || 'Authentication rejected. Please check your credentials.');
      }

      if (onSuccess) {
        onSuccess(data.user, data.token);
      }
    } catch (err: any) {
      console.warn('[CLIENT LOGIN] Authentication rejected:', err.message || err);
      setLoginError(err.message || 'Connecting failure to secure portal.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail.trim()) {
      setForgotError('Please enter your registered email address.');
      return;
    }

    setForgotLoading(true);
    setForgotError('');
    setForgotSuccess(false);
    setIsTestingMode(false);
    setDeliveredTo('');

    try {
      const activeInstId =
        (loginRole === 'admin' && adminInstitutionId.trim()) ||
        selectedInst?.id ||
        institutions[0]?.id ||
        'default';
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotEmail.trim(),
          institutionId: activeInstId
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      let data: any = null;
      if (contentType.includes('application/json')) {
        data = await res.json();
      } else {
        const text = await res.text();
        console.error('[CLIENT FORGOT PASSWORD ERROR] Unexpected non-JSON response:', text.slice(0, 300));
        throw new Error(`The security service returned an unexpected response (HTTP ${res.status}). Please verify service status.`);
      }

      if (res.ok && data.success) {
        setForgotStep('otp');
        setOtpCountdown(60);
        setForgotMessage(data.message);
        setIsTestingMode(Boolean(data.isTestingMode || data.isSandbox));
        setDeliveredTo(data.deliveredTo || forgotEmail.trim());
      } else {
        setForgotError(data.error || 'Failed to dispatch OTP verification code.');
      }
    } catch (err: any) {
      console.error('[CLIENT FORGOT PASSWORD ERROR] Complete server error details:', err);
      setForgotError(err.message || 'A secure server connection could not be established.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpCode.trim() || otpCode.trim().length !== 6) {
      setForgotError('Please enter the 6-digit verification code.');
      return;
    }

    setForgotLoading(true);
    setForgotError('');

    try {
      const activeInstId =
        (loginRole === 'admin' && adminInstitutionId.trim()) ||
        selectedInst?.id ||
        institutions[0]?.id ||
        'default';
      const res = await apiFetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: forgotEmail.trim(),
          institutionId: activeInstId,
          otp: otpCode.trim()
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      let data: any = null;
      if (contentType.includes('application/json')) {
        data = await res.json();
      } else {
        const text = await res.text();
        console.error('[CLIENT VERIFY OTP ERROR] Unexpected non-JSON response:', text.slice(0, 300));
        throw new Error(`Verification service returned an unexpected response (HTTP ${res.status}).`);
      }

      if (res.ok && data.success) {
        setResetToken(data.resetToken);
        setForgotStep('password');
      } else {
        setForgotError(data.error || 'Incorrect or expired verification code.');
      }
    } catch (err: any) {
      console.error('[CLIENT VERIFY OTP ERROR] Complete server error details:', err);
      setForgotError(err.message || 'A secure server connection could not be established.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || !confirmPassword) {
      setForgotError('Please complete all password inputs.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setForgotError('Passwords do not match.');
      return;
    }

    setForgotLoading(true);
    setForgotError('');

    try {
      const res = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: resetToken,
          password: newPassword,
          confirmPassword: confirmPassword
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      let data: any = null;
      if (contentType.includes('application/json')) {
        data = await res.json();
      } else {
        const text = await res.text();
        console.error('[CLIENT RESET PASSWORD ERROR] Unexpected non-JSON response:', text.slice(0, 300));
        throw new Error(`Reset password service returned an unexpected response (HTTP ${res.status}).`);
      }

      if (res.ok && data.success) {
        setForgotSuccess(true);
        setForgotMessage(data.message);
        setForgotStep('email');
        setOtpCode('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setForgotError(data.error || 'Failed to update your password.');
      }
    } catch (err: any) {
      console.error('[CLIENT RESET PASSWORD ERROR] Complete server error details:', err);
      setForgotError(err.message || 'A secure server connection could not be established.');
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className={`min-h-screen flex flex-col justify-between selection:bg-navy-500 selection:text-white font-sans transition-colors duration-200 ${isDarkMode ? 'bg-charcoal-950 text-slate-100' : 'bg-paper-100 text-navy-950'}`}>
      
      {/* Brand Navigation Header */}
      <header className={`px-6 py-5 border-b backdrop-blur-md transition-colors duration-200 ${isDarkMode ? 'border-charcoal-800 bg-charcoal-900/40' : 'border-paper-300 bg-white/70 shadow-sm'}`}>
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-lg flex items-center justify-center shadow-md transition-colors ${isDarkMode ? 'bg-gold-500 text-charcoal-950' : 'bg-navy-950 text-gold-400'}`}>
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <span className={`text-xl font-bold tracking-tight block ${isDarkMode ? 'text-white' : 'text-navy-950'}`}>
                CampusConnect
              </span>
              <span className={`text-[10px] font-bold block tracking-wider uppercase ${isDarkMode ? 'text-gold-400' : 'text-gold-600'}`}>
                Unified Institutional Grievance Console
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4" />
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 flex items-center justify-center p-6 md:p-12">
        <div className="w-full max-w-5xl grid md:grid-cols-12 gap-8 items-center">
          
          {/* Informational Column */}
          <div className="md:col-span-5 space-y-6">
            <div className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold border ${
              isDarkMode ? 'bg-charcoal-900/60 border-charcoal-800 text-gold-400' : 'bg-white border-paper-300 text-navy-800 shadow-sm'
            }`}>
              <ShieldCheck className={`w-4 h-4 ${isDarkMode ? 'text-gold-400' : 'text-gold-500'}`} />
              <span>Multi-Tenant Grievance Infrastructure</span>
            </div>

            <h1 className={`text-3xl md:text-4xl font-extrabold tracking-tight leading-none ${isDarkMode ? 'text-white' : 'text-navy-950'}`}>
              Any Institution. <br />
              <span className={isDarkMode ? 'text-gold-400' : 'text-gold-600 font-semibold'}>Zero Configuration.</span>
            </h1>

            <p className={`text-sm leading-relaxed font-sans ${isDarkMode ? 'text-slate-400' : 'text-navy-800/80'}`}>
              CampusConnect provides private, enterprise-grade isolated helpdesks for universities and colleges worldwide. Submit academic tickets, write complaints securely, and resolve operations instantly.
            </p>

            <div className={`p-5 border rounded-xl space-y-3 transition-colors ${
              isDarkMode ? 'bg-charcoal-900/40 border-charcoal-800' : 'bg-white border-paper-300 shadow-sm'
            }`}>
              <h4 className={`text-xs font-bold uppercase tracking-wider ${isDarkMode ? 'text-slate-300' : 'text-navy-900'}`}>Institutional Access Controls</h4>
              <ul className={`space-y-2.5 text-xs ${isDarkMode ? 'text-slate-400' : 'text-navy-800/80'}`}>
                <li className="flex items-start gap-2">
                  <Check className={`w-4 h-4 shrink-0 mt-0.5 ${isDarkMode ? 'text-gold-500' : 'text-emerald-600'}`} />
                  <span>Verified login portals exclusively for Students, Departments, and Institution Admins.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className={`w-4 h-4 shrink-0 mt-0.5 ${isDarkMode ? 'text-gold-500' : 'text-emerald-600'}`} />
                  <span>Administrators sign in using their assigned Institution ID and secure credentials.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className={`w-4 h-4 shrink-0 mt-0.5 ${isDarkMode ? 'text-gold-500' : 'text-emerald-600'}`} />
                  <span>Complete end-to-end institution database isolation and strict role boundaries.</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Interactive Form Hub */}
          <div className="md:col-span-7">
            <div className={`border rounded-2xl shadow-xl relative transition-colors ${
              isDarkMode ? 'bg-charcoal-900 border-charcoal-800' : 'bg-white border-paper-300'
            }`}>
              
              {/* Portal Gateway Header */}
              <div className={`flex items-center justify-between border-b px-5 py-3.5 rounded-t-2xl transition-colors ${
                isDarkMode ? 'border-charcoal-800 bg-charcoal-950/60' : 'border-paper-300 bg-paper-100/60'
              }`}>
                <span className={`text-xs font-bold uppercase tracking-wider ${isDarkMode ? 'text-white' : 'text-navy-950'}`}>
                  {activeTab === 'forgot' ? 'Credential Recovery' : 'Institutional Gateway Login'}
                </span>
                <span className={`text-[10px] font-semibold uppercase tracking-wider ${isDarkMode ? 'text-gold-400' : 'text-navy-700/75'}`}>
                  Student &middot; Department &middot; Admin
                </span>
              </div>

              {/* Form Content */}
              <div className="p-6 md:p-8">
                
                {deleteSuccessMsg && (
                  <div className={`mb-6 p-4 rounded-lg flex items-start gap-3 animate-fade-in text-xs font-medium border ${
                    isDarkMode 
                      ? 'bg-emerald-950/40 border-emerald-800 text-emerald-300' 
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800 shadow-sm'
                  }`}>
                    <CheckCircle2 className={`w-4 h-4 mt-0.5 flex-shrink-0 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-600'}`} />
                    <div>
                      <p className={`font-extrabold uppercase tracking-wider text-[10px] mb-0.5 ${isDarkMode ? 'text-white' : 'text-emerald-900'}`}>Removal Successful</p>
                      <p className={`font-sans leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-emerald-800/80'}`}>{deleteSuccessMsg}</p>
                    </div>
                  </div>
                )}
                
                {/* INSTITUTION SELECTION BEFORE LOGIN OR FORGOT PASSWORD */}
                {(activeTab === 'login' || activeTab === 'forgot') && !selectedInst ? (
                  <div className="space-y-6 animate-fade-in relative z-20">
                    <div className="space-y-1">
                      <h3 className={`text-base font-bold uppercase tracking-tight ${isDarkMode ? 'text-white' : 'text-navy-950'}`}>Select Your Institution</h3>
                      <p className={`text-xs font-sans ${isDarkMode ? 'text-slate-300' : 'text-navy-700/70'}`}>Search and choose your university or college portal to proceed to your secure gateway.</p>
                    </div>

                    {/* Autocomplete Search input & dropdown overlay */}
                    <div className="relative" ref={dropdownRef}>
                      <div className="relative">
                        <Building className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 ${isDarkMode ? 'text-gold-400' : 'text-navy-700'}`} />
                        <input
                          type="text"
                          value={searchQuery}
                          onFocus={() => setIsDropdownOpen(true)}
                          onClick={() => setIsDropdownOpen(true)}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSearchQuery(val);
                            setIsDropdownOpen(true);
                            // If the typed query exactly matches an institution's name, set selectedInstId, otherwise clear it
                            const found = institutions.find(i => i.name.toLowerCase() === val.toLowerCase());
                            if (found) {
                              setSelectedInstId(found.id);
                            } else {
                              setSelectedInstId('');
                            }
                          }}
                          placeholder="Search and select your institution..."
                          className={`w-full pl-10 pr-10 py-2.5 border rounded-lg text-xs font-semibold transition-all focus:outline-none focus:ring-1 ${
                            isDarkMode
                              ? 'bg-charcoal-950 border-charcoal-700 text-white placeholder-slate-400 focus:border-gold-500 focus:ring-gold-500'
                              : 'bg-paper-50 border-paper-300 text-navy-950 placeholder-slate-400 focus:border-navy-900 focus:ring-navy-900 shadow-sm'
                          }`}
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setSelectedInstId('');
                              setIsDropdownOpen(true);
                            }}
                            className={`absolute right-3 top-1/2 -translate-y-1/2 p-0.5 rounded-full cursor-pointer transition-colors ${
                              isDarkMode ? 'text-slate-400 hover:text-white hover:bg-charcoal-800' : 'text-slate-400 hover:text-navy-950 hover:bg-paper-200'
                            }`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Dropdown Overlay */}
                      {isDropdownOpen && (
                        <div className={`absolute left-0 right-0 top-full mt-1.5 z-50 border rounded-xl overflow-hidden shadow-2xl animate-fade-in divide-y ${
                          isDarkMode 
                            ? 'bg-charcoal-950 border-charcoal-800 divide-charcoal-900/50' 
                            : 'bg-white border border-paper-300 divide-paper-200'
                        }`}>
                          <div className="max-h-[220px] overflow-y-auto custom-scrollbar">
                            {institutions.filter(inst => inst.name.toLowerCase().includes(searchQuery.toLowerCase())).length === 0 ? (
                              <div className={`p-5 text-center text-xs font-sans ${isDarkMode ? 'text-slate-400' : 'text-navy-700/70'}`}>
                                No institutions match your search.
                              </div>
                            ) : (
                              institutions
                                .filter(inst => inst.name.toLowerCase().includes(searchQuery.toLowerCase()))
                                .map(inst => {
                                  const isSelected = selectedInstId === inst.id;
                                  return (
                                    <button
                                      key={inst.id}
                                      type="button"
                                      onClick={() => {
                                        setSearchQuery(inst.name);
                                        setSelectedInstId(inst.id);
                                        setIsDropdownOpen(false);
                                      }}
                                      className={`w-full p-2.5 flex items-center justify-between text-left transition-all cursor-pointer ${
                                        isSelected
                                          ? (isDarkMode ? 'bg-charcoal-900 border-l-2 border-gold-500 text-white' : 'bg-navy-50 border-l-2 border-navy-900 text-navy-950')
                                          : `border-l-2 border-transparent ${isDarkMode ? 'text-slate-200 hover:bg-charcoal-900/60' : 'text-navy-800 hover:bg-paper-100/50'}`
                                      }`}
                                    >
                                      <div className="flex items-center gap-3 min-w-0">
                                        <InstitutionLogo
                                          logo={inst.logo}
                                          name={inst.name}
                                          size="sm"
                                          isDarkMode={isDarkMode}
                                        />
                                        <div className="min-w-0">
                                          <h4 className={`text-xs font-bold leading-tight truncate ${isDarkMode ? 'text-white' : 'text-navy-950'}`}>{inst.name}</h4>
                                          <p className={`text-[10px] font-medium mt-0.5 truncate uppercase tracking-wider ${isDarkMode ? 'text-slate-300' : 'text-navy-700/70'}`}>
                                            {inst.type} <span className={isDarkMode ? 'text-slate-500' : 'text-slate-400'}>•</span> {inst.city}, {inst.country}
                                          </p>
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-2 flex-shrink-0">
                                        {inst.website && (
                                          <span className={`hidden sm:inline text-[9px] font-mono max-w-[120px] truncate ${isDarkMode ? 'text-slate-400' : 'text-navy-600/70'}`}>
                                            {inst.website.replace(/^https?:\/\//, '')}
                                          </span>
                                        )}
                                        {isSelected && (
                                          <div className={`w-4.5 h-4.5 rounded-full flex items-center justify-center text-white shadow-sm ${isDarkMode ? 'bg-gold-500 text-charcoal-950' : 'bg-navy-950'}`}>
                                            <Check className="w-2.5 h-2.5 stroke-[3.5]" />
                                          </div>
                                        )}
                                      </div>
                                    </button>
                                  );
                                })
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!selectedInstId}
                      onClick={async () => {
                        const found = institutions.find(i => i.id === selectedInstId);
                        if (found) {
                          setSelectedInst(found);
                          setLoginError('');
                          setLoginRole('student');
                        }
                      }}
                      className={`w-full py-3 font-bold text-xs uppercase tracking-wider rounded-lg shadow-md cursor-pointer transition-all flex items-center justify-center gap-2 mt-2 disabled:opacity-40 ${
                        isDarkMode
                          ? 'bg-gold-500 hover:bg-gold-400 text-charcoal-950'
                          : 'bg-navy-950 hover:bg-navy-900 text-white'
                      }`}
                    >
                      <span>Continue to Portal</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Selected Institution Banner */}
                    {(activeTab === 'login' || activeTab === 'forgot') && selectedInst && (
                      <div className={`mb-4 p-3 border rounded-xl flex items-center justify-between gap-3 animate-fade-in ${
                        isDarkMode
                          ? 'bg-charcoal-950/80 border-charcoal-800'
                          : 'bg-navy-50/70 border border-navy-100'
                      }`}>
                        <div className="flex items-center gap-3 min-w-0">
                          <InstitutionLogo
                            logo={selectedInst.logo}
                            name={selectedInst.name}
                            size="md"
                            isDarkMode={isDarkMode}
                          />
                          <div className="min-w-0">
                            <p className={`text-[9px] font-extrabold uppercase tracking-wider ${isDarkMode ? 'text-gold-400' : 'text-navy-700'}`}>
                              {selectedInst.type || 'Institution'} Portal
                            </p>
                            <h3 className={`text-xs sm:text-sm font-bold leading-tight mt-0.5 truncate ${isDarkMode ? 'text-white' : 'text-navy-950'}`}>
                              {selectedInst.name}
                            </h3>
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setSelectedInst(null);
                            setSelectedInstId('');
                            setSearchQuery('');
                          }}
                          className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md border transition-colors cursor-pointer shrink-0 ${
                            isDarkMode
                              ? 'text-slate-400 hover:text-white hover:bg-charcoal-900 border-charcoal-800'
                              : 'text-navy-600 hover:text-navy-950 hover:bg-paper-100 border-paper-200'
                          }`}
                        >
                          Change
                        </button>
                      </div>
                    )}

                    {/* 1. LOGIN TAB */}
                    {activeTab === 'login' && (
                  <div className="space-y-6">
                    <div className="space-y-1">
                      <h3 className={`text-base font-bold uppercase tracking-tight ${isDarkMode ? 'text-white' : 'text-navy-950'}`}>Access Secure Gateway</h3>
                      <p className={`text-xs ${isDarkMode ? 'text-slate-300' : 'text-navy-700/70'}`}>Choose your operational role and enter your authorization credentials.</p>
                    </div>

                    {/* Role selector pills */}
                    <div className={`grid grid-cols-3 gap-2 p-1 border rounded-lg ${isDarkMode ? 'bg-charcoal-950 border-charcoal-800' : 'bg-paper-100 border-paper-200'}`}>
                      <button
                        type="button"
                        onClick={() => handleAutoFill('student')}
                        className={`py-2 text-xs font-bold rounded transition-all cursor-pointer flex flex-col items-center gap-1 ${
                          loginRole === 'student' 
                            ? (isDarkMode ? 'bg-charcoal-800 text-white shadow-sm border border-charcoal-700' : 'bg-navy-950 text-white shadow-sm') 
                            : (isDarkMode ? 'text-slate-300 hover:text-white' : 'text-navy-700 hover:text-navy-950')
                        }`}
                      >
                        <User className="w-3.5 h-3.5" />
                        <span>Student</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAutoFill('department')}
                        className={`py-2 text-xs font-bold rounded transition-all cursor-pointer flex flex-col items-center gap-1 ${
                          loginRole === 'department' 
                            ? (isDarkMode ? 'bg-charcoal-800 text-white shadow-sm border border-charcoal-700' : 'bg-navy-950 text-white shadow-sm') 
                            : (isDarkMode ? 'text-slate-300 hover:text-white' : 'text-navy-700 hover:text-navy-950')
                        }`}
                      >
                        <Landmark className="w-3.5 h-3.5" />
                        <span>Department</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAutoFill('admin')}
                        className={`py-2 text-xs font-bold rounded transition-all cursor-pointer flex flex-col items-center gap-1 ${
                          loginRole === 'admin' 
                            ? (isDarkMode ? 'bg-charcoal-800 text-white shadow-sm border border-charcoal-700' : 'bg-navy-950 text-white shadow-sm') 
                            : (isDarkMode ? 'text-slate-300 hover:text-white' : 'text-navy-700 hover:text-navy-950')
                        }`}
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Admin</span>
                      </button>
                    </div>

                    {/* Form */}
                    <form onSubmit={handleLoginSubmit} className="space-y-4">
                      {loginError && (
                        <div className={`p-3 border text-xs font-semibold rounded-lg ${
                          isDarkMode 
                            ? 'bg-rose-500/10 border-rose-500/30 text-rose-300' 
                            : 'bg-rose-50 border-rose-200 text-rose-800 shadow-sm'
                        }`}>
                          {loginError}
                        </div>
                      )}

                      {loginRole === 'admin' && (
                        <div className="space-y-1.5">
                          <label className={`block text-[10px] font-bold uppercase tracking-wider ${isDarkMode ? 'text-slate-300' : 'text-navy-800/80'}`}>
                            Institution ID <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative">
                            <Building className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                            <input
                              id="landing-admin-institution-id"
                              type="text"
                              required
                              value={adminInstitutionId}
                              onChange={(e) => setAdminInstitutionId(e.target.value)}
                              placeholder="Enter your unique Institution ID (e.g., inst-...)"
                              className={`w-full pl-10 pr-4 py-2.5 border rounded-lg text-xs font-mono font-medium transition-all focus:outline-none focus:ring-1 ${
                                isDarkMode
                                  ? 'bg-charcoal-950 border-charcoal-700 text-white placeholder-slate-400 focus:border-gold-500 focus:ring-gold-500'
                                  : 'bg-paper-50 border-paper-300 text-navy-950 placeholder-slate-400 focus:border-navy-900 focus:ring-navy-900 shadow-sm'
                              }`}
                            />
                          </div>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <label className={`block text-[10px] font-bold uppercase tracking-wider ${isDarkMode ? 'text-slate-300' : 'text-navy-800/80'}`}>
                          {loginRole === 'student' ? 'Enrollment ID or Email Address' : loginRole === 'admin' ? 'Admin Email or Username' : 'Department Email or Username'}
                        </label>
                        <div className="relative">
                          <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                          <input
                            type="text"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            placeholder={loginRole === 'student' ? 'e.g., STU1001' : loginRole === 'admin' ? 'e.g., admin@institution.edu' : 'e.g., academic@campusconnect.edu'}
                            className={`w-full pl-10 pr-4 py-2.5 border rounded-lg text-xs font-medium transition-all focus:outline-none focus:ring-1 ${
                              isDarkMode
                                ? 'bg-charcoal-950 border-charcoal-700 text-white placeholder-slate-400 focus:border-gold-500 focus:ring-gold-500'
                                : 'bg-paper-50 border-paper-300 text-navy-950 placeholder-slate-400 focus:border-navy-900 focus:ring-navy-900 shadow-sm'
                            }`}
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className={`block text-[10px] font-bold uppercase tracking-wider ${isDarkMode ? 'text-slate-300' : 'text-navy-800/80'}`}>Secret Security Password</label>
                        <div className="relative">
                          <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                          <input
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter password..."
                            className={`w-full pl-10 pr-10 py-2.5 border rounded-lg text-xs font-medium transition-all focus:outline-none focus:ring-1 ${
                              isDarkMode
                                ? 'bg-charcoal-950 border-charcoal-700 text-white placeholder-slate-400 focus:border-gold-500 focus:ring-gold-500'
                                : 'bg-paper-50 border-paper-300 text-navy-950 focus:border-navy-900 focus:ring-navy-900 shadow-sm'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className={`absolute right-3 top-1/2 -translate-y-1/2 p-1 cursor-pointer ${
                              isDarkMode ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-navy-900'
                            }`}
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('forgot');
                            setForgotError('');
                            setForgotSuccess(false);
                          }}
                          className={`text-[11px] font-semibold hover:underline cursor-pointer ${
                            isDarkMode ? 'text-gold-400 hover:text-gold-300' : 'text-navy-700 hover:text-navy-950'
                          }`}
                        >
                          Forgot Password?
                        </button>
                      </div>

                      <button
                        type="submit"
                        disabled={loginLoading}
                        className={`w-full py-3 font-bold text-xs uppercase tracking-wider rounded-lg shadow-md cursor-pointer transition-all flex items-center justify-center gap-2 mt-2 disabled:opacity-50 ${
                          isDarkMode
                            ? 'bg-gold-500 hover:bg-gold-600 text-charcoal-950'
                            : 'bg-navy-950 hover:bg-navy-900 text-white'
                        }`}
                      >
                        {loginLoading ? 'Authenticating...' : 'Sign In to Secure Workspace'}
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </form>

                    {/* Institutional enrollment notice for students */}
                    {loginRole === 'student' && (
                      <div className={`pt-4 border-t text-center ${isDarkMode ? 'border-charcoal-800' : 'border-paper-200'}`}>
                        <p className={`text-[11px] leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-navy-700/75'}`}>
                          Student accounts are provisioned exclusively by your Institution Administrator. Contact your campus admin for login credentials.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* 3. FORGOT PASSWORD TAB */}
                {activeTab === 'forgot' && (
                  <div className="space-y-6 py-4 animate-fade-in">
                    <div className="text-center space-y-2">
                      <div className={`mx-auto w-12 h-12 rounded-full flex items-center justify-center border ${
                        isDarkMode 
                          ? 'bg-charcoal-900 border-charcoal-700 text-gold-400' 
                          : 'bg-navy-50 border-navy-100 text-navy-900'
                      }`}>
                        <Lock className="w-5 h-5 animate-pulse" />
                      </div>
                      <h3 className={`text-base font-bold uppercase tracking-tight ${isDarkMode ? 'text-white' : 'text-navy-950'}`}>Recover Credentials</h3>
                      <p className={`text-xs leading-relaxed max-w-sm mx-auto ${isDarkMode ? 'text-slate-300' : 'text-navy-700/70'}`}>
                        {forgotStep === 'email' && 'Enter your registered email address to receive a secure, time-limited OTP code.'}
                        {forgotStep === 'otp' && 'Enter the 6-digit verification code sent to your registered email.'}
                        {forgotStep === 'password' && 'Enter and confirm your new secure password.'}
                      </p>
                    </div>

                    {forgotError && (
                      <div className={`p-3.5 border rounded-lg text-xs font-semibold flex items-start gap-2 max-w-sm mx-auto ${
                        isDarkMode 
                          ? 'bg-rose-500/10 border-rose-500/30 text-rose-300' 
                          : 'bg-rose-50 border-rose-200 text-rose-800 shadow-sm'
                      }`}>
                        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                        <span>{forgotError}</span>
                      </div>
                    )}

                    {forgotSuccess ? (
                      <div className="space-y-5 max-w-sm mx-auto text-center">
                        <div className={`mx-auto w-12 h-12 rounded-full border flex items-center justify-center ${
                          isDarkMode 
                            ? 'bg-emerald-950/40 border-emerald-800 text-emerald-400' 
                            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        } animate-bounce`}>
                          <CheckCircle2 className="w-6 h-6" />
                        </div>
                        
                        <div className="space-y-2">
                          <h4 className={`text-sm font-bold uppercase tracking-wider ${isDarkMode ? 'text-emerald-400' : 'text-emerald-800'}`}>Reset Successful</h4>
                          <p className={`text-xs ${isDarkMode ? 'text-slate-300' : 'text-navy-800/80'}`}>
                            {forgotMessage}
                          </p>
                        </div>

                        <button
                          onClick={() => {
                            setActiveTab('login');
                            setForgotSuccess(false);
                            setForgotStep('email');
                          }}
                          className={`w-full py-2.5 text-xs font-bold uppercase tracking-wider rounded-lg shadow-md cursor-pointer transition-all border-0 ${
                            isDarkMode
                              ? 'bg-gold-500 hover:bg-gold-400 text-charcoal-950'
                              : 'bg-navy-950 hover:bg-navy-900 text-white'
                          }`}
                        >
                          Sign In Now
                        </button>
                      </div>
                    ) : (
                      <>
                        {forgotStep === 'email' && (
                          <form onSubmit={handleForgotSubmit} className="space-y-4 max-w-sm mx-auto">
                            <div>
                              <label className={`block text-[10px] font-bold uppercase tracking-widest mb-1.5 ${isDarkMode ? 'text-slate-300' : 'text-navy-800/85'}`}>
                                Selected Educational Institution
                              </label>
                              <div className={`p-2.5 rounded-lg border text-xs flex items-center gap-2.5 ${
                                isDarkMode 
                                  ? 'border-charcoal-700 bg-charcoal-950/60 text-white' 
                                  : 'border-paper-300 bg-paper-100/50 text-navy-950 shadow-inner'
                              }`}>
                                <InstitutionLogo
                                  logo={selectedInst?.logo}
                                  name={selectedInst?.name}
                                  size="xs"
                                  isDarkMode={isDarkMode}
                                />
                                <span className="truncate font-semibold">{selectedInst ? selectedInst.name : 'Central Directory (General)'}</span>
                              </div>
                            </div>

                            <div>
                              <label className={`block text-[10px] font-bold uppercase tracking-widest mb-1.5 ${isDarkMode ? 'text-slate-300' : 'text-navy-800/85'}`}>
                                Your Registered Email Address
                              </label>
                              <div className="relative">
                                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                <input
                                  type="email"
                                  required
                                  value={forgotEmail}
                                  onChange={(e) => setForgotEmail(e.target.value)}
                                  placeholder="e.g. student@institution.edu"
                                  className={`w-full pl-10 pr-4 py-2.5 border rounded-lg text-xs font-medium transition-all focus:outline-none focus:ring-1 ${
                                    isDarkMode
                                      ? 'bg-charcoal-950 border-charcoal-700 text-white placeholder-slate-400 focus:border-gold-500 focus:ring-gold-500'
                                      : 'bg-paper-50 border-paper-300 text-navy-950 placeholder-slate-400 focus:border-navy-900 focus:ring-navy-900 shadow-sm'
                                  }`}
                                />
                              </div>
                            </div>

                            <button
                              type="submit"
                              disabled={forgotLoading}
                              className={`w-full py-2.5 text-xs font-bold uppercase tracking-wider rounded-lg shadow-md cursor-pointer transition-all flex items-center justify-center gap-2 border-0 ${
                                isDarkMode
                                  ? 'bg-gold-500 hover:bg-gold-400 text-charcoal-950 disabled:opacity-40'
                                  : 'bg-navy-950 hover:bg-navy-900 text-white disabled:opacity-40'
                              }`}
                            >
                              {forgotLoading ? (
                                <span>Generating Security Code...</span>
                              ) : (
                                <span>Send OTP Verification Code</span>
                              )}
                            </button>
                          </form>
                        )}

                        {forgotStep === 'otp' && (
                          <form onSubmit={handleVerifyOtpSubmit} className="space-y-4 max-w-sm mx-auto">
                            <div className="text-center">
                              <p className={`text-xs ${isDarkMode ? 'text-slate-300' : 'text-navy-800'}`}>
                                OTP dispatched to <strong className={isDarkMode ? 'text-gold-400' : 'text-navy-950 font-bold'}>{deliveredTo || forgotEmail}</strong>
                              </p>
                            </div>

                            <div>
                              <label className={`block text-[10px] font-bold uppercase tracking-widest mb-1.5 text-center ${isDarkMode ? 'text-slate-300' : 'text-navy-800/85'}`}>
                                Enter 6-Digit Code
                              </label>
                              <input
                                type="text"
                                maxLength={6}
                                required
                                value={otpCode}
                                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                                placeholder="6-digit code"
                                className={`w-full text-center py-2.5 tracking-[0.5em] font-extrabold text-sm rounded-lg border transition-all focus:outline-none focus:ring-1 ${
                                  isDarkMode
                                    ? 'border-charcoal-700 bg-charcoal-950/80 text-gold-400 focus:border-gold-500 focus:ring-gold-500'
                                    : 'border-paper-300 bg-paper-50 text-navy-950 focus:border-navy-900 focus:ring-navy-900 shadow-sm'
                                }`}
                              />
                            </div>

                            <button
                              type="submit"
                              disabled={forgotLoading}
                              className={`w-full py-2.5 text-xs font-bold uppercase tracking-wider rounded-lg shadow-md cursor-pointer transition-all flex items-center justify-center gap-2 border-0 ${
                                isDarkMode
                                  ? 'bg-gold-500 hover:bg-gold-400 text-charcoal-950 disabled:opacity-40'
                                  : 'bg-navy-950 hover:bg-navy-900 text-white disabled:opacity-40'
                              }`}
                            >
                              {forgotLoading ? (
                                <span>Verifying Secure Code...</span>
                              ) : (
                                <span>Verify Security OTP</span>
                              )}
                            </button>

                            <div className="text-center pt-1.5">
                              {otpCountdown > 0 ? (
                                <p className={`text-[10px] font-mono ${isDarkMode ? 'text-slate-400' : 'text-navy-700/70'}`}>
                                  Resend available in <span className="font-semibold">{otpCountdown}s</span>
                                </p>
                              ) : (
                                <button
                                  type="button"
                                  onClick={handleForgotSubmit}
                                  className={`text-[11px] font-bold underline cursor-pointer bg-transparent border-0 p-0 ${
                                    isDarkMode ? 'text-gold-400 hover:text-gold-300' : 'text-navy-800 hover:text-navy-950'
                                  }`}
                                >
                                  Resend Verification Code
                                </button>
                              )}
                            </div>

                            {isTestingMode && (
                              <div className={`p-3.5 border rounded-xl text-left space-y-1.5 shadow-sm ${
                                isDarkMode ? 'bg-charcoal-950 border-charcoal-800 text-slate-300' : 'bg-amber-50 border-amber-200 text-amber-900'
                              }`}>
                                <div className={`flex items-center justify-between border-b pb-1.5 ${isDarkMode ? 'border-charcoal-800' : 'border-amber-200'}`}>
                                  <span className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1 ${isDarkMode ? 'text-gold-400' : 'text-amber-900'}`}>
                                    <Sparkles className="w-3 h-3" />
                                    Resend Testing Mode Redirect
                                  </span>
                                </div>
                                <p className={`text-[11px] leading-relaxed ${isDarkMode ? 'text-slate-300' : 'text-amber-900'}`}>
                                  {forgotMessage || `Resend sandbox sender (onboarding@resend.dev) routed the 6-digit code to ${deliveredTo || 'the verified Resend owner email'}. Check that inbox (and Spam) to enter the code.`}
                                </p>
                              </div>
                            )}
                          </form>
                        )}

                        {forgotStep === 'password' && (
                          <form onSubmit={handleResetPasswordSubmit} className="space-y-4 max-w-sm mx-auto">
                            <div className="text-center">
                              <p className={`text-xs font-semibold flex items-center justify-center gap-1.5 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                <Check className="w-4 h-4" /> OTP Code Verified Successfully
                              </p>
                            </div>

                            <div>
                              <label className={`block text-[10px] font-bold uppercase tracking-widest mb-1.5 ${isDarkMode ? 'text-slate-300' : 'text-navy-800/85'}`}>
                                New Secure Password
                              </label>
                              <input
                                type="password"
                                required
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                placeholder="••••••••"
                                className={`w-full px-4 py-2.5 border rounded-lg text-xs font-medium transition-all focus:outline-none focus:ring-1 ${
                                  isDarkMode
                                    ? 'bg-charcoal-950 border-charcoal-700 text-white placeholder-slate-400 focus:border-gold-500 focus:ring-gold-500'
                                    : 'bg-paper-50 border-paper-300 text-navy-950 focus:border-navy-900 focus:ring-navy-900 shadow-sm'
                                }`}
                              />
                            </div>

                            <div>
                              <label className={`block text-[10px] font-bold uppercase tracking-widest mb-1.5 ${isDarkMode ? 'text-slate-300' : 'text-navy-800/85'}`}>
                                Confirm New Password
                              </label>
                              <input
                                type="password"
                                required
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                placeholder="••••••••"
                                className={`w-full px-4 py-2.5 border rounded-lg text-xs font-medium transition-all focus:outline-none focus:ring-1 ${
                                  isDarkMode
                                    ? 'bg-charcoal-950 border-charcoal-700 text-white placeholder-slate-400 focus:border-gold-500 focus:ring-gold-500'
                                    : 'bg-paper-50 border-paper-300 text-navy-950 focus:border-navy-900 focus:ring-navy-900 shadow-sm'
                                }`}
                              />
                            </div>

                            <button
                              type="submit"
                              disabled={forgotLoading}
                              className={`w-full py-2.5 text-xs font-bold uppercase tracking-wider rounded-lg shadow-md cursor-pointer transition-all flex items-center justify-center gap-2 border-0 ${
                                isDarkMode
                                  ? 'bg-gold-500 hover:bg-gold-400 text-charcoal-950 disabled:opacity-40'
                                  : 'bg-navy-950 hover:bg-navy-900 text-white disabled:opacity-40'
                              }`}
                            >
                              {forgotLoading ? (
                                <span>Updating Password...</span>
                              ) : (
                                <span>Apply New Password</span>
                              )}
                            </button>
                          </form>
                        )}
                      </>
                    )}

                    <div className="text-center pt-2">
                      <button
                        onClick={() => {
                          setActiveTab('login');
                          setForgotStep('email');
                          setForgotError('');
                          setForgotSuccess(false);
                          setOtpCode('');
                          setNewPassword('');
                          setConfirmPassword('');
                        }}
                        className={`text-xs font-bold hover:underline cursor-pointer bg-transparent border-0 p-0 ${
                          isDarkMode ? 'text-gold-400 hover:text-gold-300' : 'text-navy-800 hover:text-navy-950'
                        }`}
                      >
                        ← Back to Secure Portal Login
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

              </div>

            </div>
          </div>

        </div>
      </main>

      {/* Footer */}
      <footer className={`px-6 py-6 border-t font-sans font-medium text-xs ${
        isDarkMode 
          ? 'border-charcoal-800 bg-charcoal-950/60 text-slate-400' 
          : 'border-paper-300 bg-paper-50 text-navy-800/75 shadow-sm'
      }`}>
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>&copy; {new Date().getFullYear()} CampusConnect Academic Platform. All rights reserved.</span>
          <div className="flex items-center gap-4 text-[11px] uppercase tracking-wider">
            <span className="hover:text-gold-400 transition-colors cursor-default">Isolated Tenant Workspace</span>
            <span className="text-slate-500">&middot;</span>
            <span className="hover:text-gold-400 transition-colors cursor-default">Role-Based Access Control</span>
          </div>
        </div>
      </footer>

    </div>
  );
}
