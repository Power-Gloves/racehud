interface Props {
  task?: string
  progress?: number
  message?: string | null
  error?: string | null
  dismiss: () => void
}

export function StageActivity({task,progress,message,error,dismiss}:Props) {
  if (task) {
    const value = progress == null ? undefined : Math.round(Math.max(0,Math.min(1,progress))*100)
    return <div className="activity-layer">
      <div className="activity-panel">
        <span aria-hidden="true">{value == null ? task : value+'%'}</span>
        <div className="activity-meter" role="progressbar" aria-label={task} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
          <i style={{width:value==null?'34%':value+'%'}}/>
        </div>
      </div>
    </div>
  }
  if (!error && !message) return null
  return <div className="activity-toast" role={error?'alert':'status'}>
    <span>{error || message}</span>
    <button type="button" aria-label="关闭提示" onClick={dismiss}>×</button>
  </div>
}
