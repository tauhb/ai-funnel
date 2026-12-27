// Generated (AI Funnel): the server's Vietnamese dictionary, split into 3 files (each under 2 MB).
import P1 from './vi-server-1.js';
import P2 from './vi-server-2.js';
import P3 from './vi-server-3.js';
// hand-kept additions, last so they win
import P4 from './vi-server-4.js';

const VI_SERVER: Record<string, string> = { ...P1, ...P2, ...P3, ...P4 };
// German quotation marks („…“) left in a translation become the ones used in Vietnamese
for (const [de, vi] of Object.entries(VI_SERVER)) if (vi.includes('„')) VI_SERVER[de] = vi.replace(/„([^„“”]*)“/g, '“$1”');
export default VI_SERVER;
