// "Report a problem" on every page of the site. Its form (public/report.js) is fetched when the button is pressed, so a page carries
// only the button. The pages written as HTML take the button whole, and React takes its name and what the press does.
export const REPORT = 'Report a problem';
const FORM = '/report.js', LOST = "That didn't open. Please try again.";

export const reportButton = (className = '') => `<button${className && ` class="${className}"`} type="button" data-report onclick="import('${FORM}').then((m) => m.open()).catch(() => alert('${LOST.replaceAll("'", "\\'")}'))">${REPORT}</button>`;

export const openReport = () => void import(/* @vite-ignore */ FORM).then((m) => m.open()).catch(() => alert(LOST));
