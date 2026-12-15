export default function PlayerLoading() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6" style={{ background: 'rgb(var(--pool-bg))' }}>
      <div
        className="w-20 h-20 rounded-full"
        style={{
          background: 'radial-gradient(circle at 35% 35%, #e6a81799, #e6a81744 55%, #e6a81711)',
          border: '2px solid #e6a81744',
          animation: 'profileSpin 1s linear infinite',
          boxShadow: '0 0 24px #e6a81733',
        }}
      />
      <p className="font-heading text-sm tracking-[0.25em] text-pool-chalk-dim">LOADING PROFILE…</p>
      <style>{`@keyframes profileSpin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
