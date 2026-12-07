import type { OpenPlayRecap } from "./open-play-recap";
import { displayDate } from "./play";

export const recapCardSize = { width: 960, height: 856 };

export async function renderRecapCard(recap: OpenPlayRecap) {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, recapCardSize);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Card rendering is unavailable.");
  const ctx = context;

  function block(x: number, y: number, width: number, height: number, radius: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fill();
  }

  function text(value: string, x: number, y: number, size: number, color: string, weight = 700, width = 840) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px system-ui, sans-serif`;
    if (ctx.measureText(value).width > width) {
      const characters = Array.from(value);
      while (characters.length && ctx.measureText(`${characters.join("")}…`).width > width) characters.pop();
      value = `${characters.join("")}…`;
    }
    ctx.fillText(value, x, y);
  }

  const sky = ctx.createLinearGradient(30, 0, canvas.width, canvas.height);
  sky.addColorStop(0, "#101436");
  sky.addColorStop(1, "#2647ae");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(832, 176);
  ctx.rotate(-0.34);
  ctx.strokeStyle = "#7397ed55";
  ctx.lineWidth = 5;
  ctx.strokeRect(-120, -228, 240, 456);
  ctx.strokeRect(-120, -59, 240, 118);
  ctx.beginPath();
  ctx.moveTo(0, -228); ctx.lineTo(0, -59);
  ctx.moveTo(0, 59); ctx.lineTo(0, 228);
  ctx.stroke();
  ctx.restore();

  block(58, 54, 168, 54, 27, "#dcf57c");
  text("PHILSA", 81, 91, 29, "#192343", 850);
  text("OPEN PLAY RECAP", 58, 167, 26, "#d5dcff", 800);
  text(recap.playerName, 58, 253, 66, "#fff", 850, 840);
  text(recap.title, 60, 316, 40, "#fff", 760);
  text(`${recap.venue} · ${displayDate(recap.startsAt)}`, 60, 364, 29, "#e2e9ff", 600);

  const stats: [string, number][] = [["Games", recap.games.length], ["Wins", recap.wins], ["Losses", recap.games.length - recap.wins], ["XP earned", recap.matchXp + recap.challengeXp]];
  stats.forEach(([label, value], index) => {
    const x = 60 + 214 * index;
    block(x, 417, 198, 163, 24, index === 3 ? "#dcf57c" : "#fff");
    text(String(value), x + 23, 505, 57, "#181e3b", 850, 152);
    text(label, x + 23, 546, 25, "#3b486b", 750, 152);
  });

  block(60, 622, 840, 173, 28, "#e9f1ff");
  const { badge } = recap;
  if (badge) {
    text("NEXT BADGE", 90, 666, 24, "#46537b", 800);
    text(badge.title, 90, 718, 39, "#181e3b", 820, 575);
    text(`${badge.current}/${badge.target}`, 754, 718, 30, "#164199", 800, 112);
    block(90, 745, 778, 16, 8, "#c4d5f5");
    if (badge.current) block(90, 745, 778 * badge.current / badge.target, 16, 8, "#244fbd");
  } else {
    text(recap.hasProfile ? "All badges unlocked" : "Keep playing with PHILSA", 90, 724, 39, "#181e3b", 820, 770);
  }

  return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error("Card rendering failed."));
  }, "image/png"));
}
