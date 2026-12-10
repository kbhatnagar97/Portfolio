import achievementsData from '../content/achievements.json';
import profileData from '../content/profile.json';
import projectsData from '../content/projects.json';

// The four first screen numbers from the JSON alone, so the race page's build time render shares them without data.ts.
export const PROJECT_COUNT = projectsData.length;
export const LIVE_COUNT = projectsData.filter((p) => p.live).length;
// awards only, not certificates; one per scanned award image
export const AWARD_COUNT = achievementsData.filter((a) => /award/i.test(a.TITLE)).reduce((n, a) => n + a.IMAGES.length, 0);

export const YEARS_EXPERIENCE = (() => {
  const [y, m] = profileData.careerStart.split('-').map(Number);
  const now = new Date();
  return Math.floor(now.getFullYear() - y + (now.getMonth() + 1 - m) / 12);
})();
