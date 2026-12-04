import React, { useState } from 'react';

interface LoginPageProps {
  onCustomerSignIn: (email: string) => void;
  onEnterAdminLogin: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onCustomerSignIn,
  onEnterAdminLogin,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCustomerSignIn(email.trim() || 'Guest');
  };

  return (
    <div className="page-enter py-section-sm lg:py-section px-page-margin">
      <form
        onSubmit={handleSubmit}
        className="max-w-md mx-auto bg-surface text-on-surface rounded-xl p-gutter-lg lg:p-gutter-xl shadow-md flex flex-col gap-gutter-md"
      >
        <h1 className="font-headline text-headline-lg-mobile lg:text-headline-xl text-secondary uppercase text-center">
          Customer Login
        </h1>
        <input
          type="text"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email or Phone"
          aria-label="Email or Phone"
          className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          className="rounded-lg border border-outline-subtle bg-surface-container/50 px-3 py-2.5 text-on-surface focus:outline-2 focus:outline-primary"
        />
        <button
          type="submit"
          className="btn-proto w-full bg-primary text-on-primary font-label text-label-lg py-3 rounded-full cursor-pointer hover:bg-flame-yellow"
        >
          Sign In
        </button>
        <div className="border-t border-outline-subtle pt-gutter-sm flex flex-col gap-2 text-center">
          <button
            type="button"
            onClick={onEnterAdminLogin}
            className="btn-proto w-full bg-secondary text-cream-gold font-label text-label-lg py-3 rounded-full cursor-pointer hover:bg-chocolate-dark"
          >
            Open Admin Panel →
          </button>
        </div>
      </form>
    </div>
  );
};
