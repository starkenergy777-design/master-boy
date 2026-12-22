import React from 'react';

interface AndroidFrameProps {
  children: React.ReactNode;
  onAndroidBack?: () => void;
  onAndroidHome?: () => void;
}

export const AndroidFrame: React.FC<AndroidFrameProps> = ({ children }) => {
  return (
    <div className="mb-application h-[100dvh] max-h-[100dvh] bg-[#1c3e60] flex justify-center text-slate-900 antialiased selection:bg-amber-500 selection:text-black overflow-hidden">
      <div className="mb-site-frame w-full max-w-lg h-full max-h-[100dvh] bg-[#1c3e60] sm:border-x sm:border-slate-200/80 sm:shadow-2xl flex flex-col relative overflow-hidden">
        {children}
      </div>
    </div>
  );
};
