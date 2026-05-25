/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export default function App() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans flex flex-col p-8 overflow-hidden items-center justify-center">
      <div className="max-w-2xl w-full flex flex-col">
        {/* Header styling adapted from the Clean Minimalism systems overview */}
        <header className="flex justify-between items-end mb-8">
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest mb-1">Gateway Operations</p>
            <h1 className="text-3xl font-light text-slate-800">EscrowCommand Context</h1>
          </div>
          <div className="flex gap-3">
            <div className="flex flex-col items-end">
              <p className="text-xs text-slate-400">System Status</p>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                <span className="text-sm font-medium">Healthy</span>
              </div>
            </div>
          </div>
        </header>

        <div className="bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden mb-6">
          <div className="px-6 py-5 border-b border-slate-100">
            <p className="text-sm text-slate-600 font-medium">
              The requested backend code and schemas have been successfully generated in the environment. React UI elements have intentionally been bypassed in observance of architectural constraints.
            </p>
          </div>
          <div className="flex-1 p-6">
            <ul className="relative pl-6 border-l border-slate-100 space-y-8">
              <li className="relative">
                <div className="absolute -left-[29px] top-1 w-2.5 h-2.5 rounded-full bg-slate-900 border-2 border-white shadow-sm"></div>
                <div className="flex items-start">
                  <span className="hidden">
                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4" /></svg>
                  </span>
                  <div>
                    <strong className="text-[11px] font-bold text-slate-400 mb-1 block uppercase tracking-wider">schema.sql</strong>
                    <div className="text-xs text-slate-600 leading-relaxed font-medium">Provides strict schema normalization, transaction RPC functionality, and enforces granular Row Level Security (RLS).</div>
                  </div>
                </div>
              </li>
              <li className="relative">
                <div className="absolute -left-[29px] top-1 w-2.5 h-2.5 rounded-full bg-indigo-500 border-2 border-white shadow-sm"></div>
                <div className="flex items-start">
                  <span className="hidden">
                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" /></svg>
                  </span>
                  <div>
                    <strong className="text-[11px] font-bold text-slate-400 mb-1 block uppercase tracking-wider">app/actions/operations.ts</strong>
                    <div className="text-xs text-slate-600 leading-relaxed font-medium">Implements strictly-typed Next.js Server Actions wrapping @supabase/ssr.</div>
                  </div>
                </div>
              </li>
            </ul>
          </div>
        </div>

        <div className="bg-indigo-600 rounded-xl p-5 text-white">
          <h4 className="text-xs font-bold uppercase tracking-wider mb-2 opacity-80">Directory Path Note</h4>
          <div className="flex justify-between items-center text-sm">
            <span>You can download or view these structural paths through the file explorer logic tree.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
