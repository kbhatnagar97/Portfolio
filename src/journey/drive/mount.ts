// The seam the journey lap lazy loads (src/journey/lap/Drive.tsx). Where WebGL 2 is missing or only a software rasteriser
// runs it resolves null and the 2D lap stays; otherwise the heavy view loads and builds behind the 2D stage.
import { probeWebgl2 } from '../../race/probe';
import type { IDriveStage } from '../drive-stage';

export const mountDriveView = async (host: HTMLElement, stage: IDriveStage): Promise<(() => void) | null> => {
  const probe = probeWebgl2();
  if (!probe.ok || probe.software) return null;
  const { createDriveView } = await import('./view');
  return createDriveView(host, stage, probe);
};
