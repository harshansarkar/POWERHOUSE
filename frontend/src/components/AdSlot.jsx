import React from 'react'

export default function AdSlot(){
  return (
    <div className="p-2 border rounded bg-gradient-to-tr from-white via-slate-50 to-white text-center">
      <div className="text-xs text-slate-500">Advertisement</div>
      <div className="mt-2 p-4 border rounded bg-slate-100 text-sm text-slate-600">Your AdSense / Google Ads slot here — paste ad code or use an iframe.</div>
    </div>
  )
}