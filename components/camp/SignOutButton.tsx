'use client';

export default function SignOutButton({ className }: { className?: string }) {
  const signOut = async () => {
    await fetch('/api/admin/login', { method: 'DELETE' });
    window.location.href = '/admin/login';
  };
  return (
    <button type="button" className={className} onClick={signOut}>
      Sign out
    </button>
  );
}
