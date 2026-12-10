// The clearance audit of both venues as lines for the build log: none when everything stands behind its barrier.
import { auditClearance, describeBreaches } from './audit';
import { layOutMonaco, layOutVegas } from './layouts';

export const checkClearance = async (): Promise<string[]> => {
  const problems: string[] = [];
  for (const layOut of [layOutMonaco, layOutVegas]) {
    const { venue, track, structures } = await layOut();
    problems.push(...describeBreaches(venue, auditClearance(track, structures)));
  }
  return problems;
};
