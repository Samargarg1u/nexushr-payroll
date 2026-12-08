import React from 'react';

export default function BrandLogo({ branding, size = 36 }) {
  if (branding?.logo_data_url) {
    return (
      <div
        className="brand-icon"
        style={{
          width: size,
          height: size,
          padding: 0,
          overflow: 'hidden',
          background: '#fff',
          border: '1px solid rgba(255,255,255,0.18)',
        }}
      >
        <img
          src={branding.logo_data_url}
          alt={branding.app_name || 'Company Logo'}
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      </div>
    );
  }

  return (
    <div
      className="brand-icon"
      style={{
        width: size,
        height: size,
        background: 'linear-gradient(135deg, #4f46e5 0%, #0ea5e9 100%)',
        boxShadow: '0 4px 12px rgba(79, 70, 229, 0.35)',
      }}
    >
      <svg
        width={Math.round(size * 0.6)}
        height={Math.round(size * 0.6)}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M5 18V6L12 13L19 6V18"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="5.5" r="2" fill="#38BDF8" />
        <circle cx="5" cy="18.5" r="1.6" fill="#E0E7FF" />
        <circle cx="19" cy="18.5" r="1.6" fill="#E0E7FF" />
      </svg>
    </div>
  );
}
