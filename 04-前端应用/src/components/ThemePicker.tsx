import { useEffect, useRef, useState } from 'react';
import { THEMES, descriptions, getTheme, type Theme } from '../themes';
import { loadHudFonts } from '../themes/fonts';
import { previewFrame } from '../themes/studio/preview';
function Thumbnail({ theme }: {
    theme: Theme;
}) {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        let active = true;
        const draw = () => {
            if (!active)
                return;
            const c = ref.current?.getContext('2d');
            if (!c)
                return;
            c.save();
            c.clearRect(0, 0, 480, 270);
            c.scale(.25, .25);
            const bg = c.createLinearGradient(0, 0, 0, 1080);
            bg.addColorStop(0, '#303d43');
            bg.addColorStop(1, '#11191b');
            c.fillStyle = bg;
            c.fillRect(0, 0, 1920, 1080);
            c.beginPath();
            c.moveTo(740, 380);
            c.lineTo(1180, 380);
            c.lineTo(1770, 1080);
            c.lineTo(150, 1080);
            c.fillStyle = '#465055';
            c.fill();
            c.strokeStyle = '#84908e';
            c.lineWidth = 5;
            c.beginPath();
            c.moveTo(740, 380);
            c.lineTo(150, 1080);
            c.moveTo(1180, 380);
            c.lineTo(1770, 1080);
            c.stroke();
            theme.drawHud(c, previewFrame)
            c.restore();
        };
        draw();
        loadHudFonts().then(draw).catch(() => { });
        return () => { active = false; };
    }, [theme]);
    return <canvas ref={ref} width={480} height={270} aria-hidden="true"/>
}
export default function ThemePicker({ themeId, onChange }: {
    themeId: string;
    onChange: (id: string) => void;
}) {
    const modal = useRef<HTMLDialogElement>(null)
    const current = getTheme(themeId)
    const [visible, setVisible] = useState(false)
    return <>
      <button type="button" className="theme-trigger" onClick={() => {setVisible(true); modal.current?.showModal()}}>
        <Thumbnail theme={current}/><span>{current.name}<small>更换主题</small></span><b>›</b>
      </button>
      <dialog className="theme-dialog" ref={modal} aria-label="HUD 主题" onClose={e => { if (!e.currentTarget.open) setVisible(false) }}
        onClick={e => { if(e.target === modal.current) modal.current.close() }}>
        <header><h2>画面主题</h2><button type="button" aria-label="关闭主题" onClick={() => modal.current?.close()}>关闭 ×</button></header>
        <div className="theme-grid">{visible && THEMES.map(t => <button key={t.id} type="button" aria-pressed={t.id === themeId}
          title={t.name} onClick={() => {onChange(t.id); modal.current?.close()}}>
          <Thumbnail theme={t}/>
          <span>{t.name}<small>{descriptions[t.id]}</small></span>
        </button>)}</div>
      </dialog>
    </>
}
