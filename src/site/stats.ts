import profileData from '../content/profile.json';
import projectsData from '../content/projects.json';

// The final page's numbers, counted from the content JSON.
export const PROJECT_COUNT = projectsData.length;
export const LIVE_COUNT = projectsData.filter((p) => p.live).length;

export const YEARS_EXPERIENCE = (() => {
  const [y, m] = profileData.careerStart.split('-').map(Number);
  const now = new Date();
  return Math.floor(now.getFullYear() - y + (now.getMonth() + 1 - m) / 12);
})();
