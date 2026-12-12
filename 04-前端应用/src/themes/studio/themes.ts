import type { Theme } from '../types';
import { design, text, rect, line, values, map, white, mono } from './graphics';
export const studioThemes: Theme[] = [
    {
        id: 'slipstream', name: '轻量尾流', preview: { bg: '#20271a', border: '#daff75', text: white, accent: '#daff75' },
        drawHud(c, f) {
            design(c, f, () => {
                const v = values(f), lime = '#daff75';
                c.shadowColor = '#050912'; c.shadowBlur = 5;
                const gradient = c.createLinearGradient(0, 790, 0, 1080);
                gradient.addColorStop(0, '#07100800');
                gradient.addColorStop(1, '#071008c9');
                rect(c, 0, 790, 1920, 290, gradient);
                text(c, v.speed, 70, 988, 162);
                text(c, v.unit, 80 + 205, 985, 23, lime, mono);
                for (let i = 0; i < 20; i++)
                    rect(c, 70 + i * 15, 1022, 9, i % 5 === 0 ? 15 : 7, i < Math.min(20, Number(v.speed) / (f.unit === 'mph' ? 5 : 8)) ? lime : '#ffffff3d');
                line(c, 510, 909, 510, 1020, lime, 3);
                text(c, 'LAP / ' + v.lap, 540, 933, 20, lime, mono);
                text(c, v.elapsed, 540, 997, 56);
                text(c, 'BEST', 1025, 933, 20, lime, mono);
                text(c, v.best, 1025, 997, 56);
                text(c, v.delta, 1845, 997, 56, v.deltaColor, undefined, 'right');
                text(c, 'DELTA', 1845, 933, 20, lime, mono, 'right');
                map(c, f, 1650, 70, 195, 150, lime);
            });
        },
    },
]
