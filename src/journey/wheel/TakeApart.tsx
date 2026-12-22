import profile from '../../content/profile.json';
import ApartPanel, { type IApartPart, type IApartStep } from '../apart/Panel';
import { SKILL_GROUPS } from '../lap/groups';

// front to back, in the order the scroll reaches them: each layer stands for a group of skills
const LAYERS: readonly { readonly skill: string; readonly layer: string }[] = [
  { skill: 'interfaces', layer: 'Buttons and dials' },
  { skill: '3d-data', layer: 'The screen' },
  { skill: 'ai', layer: 'The electronics' },
  { skill: 'shipping', layer: 'Shell and quick release' },
];

const PARTS: readonly IApartPart[] = [
  { part: 'buttons', name: '10 push buttons', step: 0 },
  { part: 'rotaries', name: '5 rotary dials', step: 0 },
  { part: 'screen', name: 'Display and shift lights', step: 1 },
  { part: 'insert', name: 'Control panel', step: 1 },
  { part: 'board', name: 'Main board', step: 2 },
  { part: 'frame', name: 'Carbon frame', step: 2 },
  { part: 'grips', name: 'Moulded grips', step: 2 },
  { part: 'shell', name: 'Rear shell', step: 3 },
  { part: 'paddles', name: 'Shift and clutch paddles', step: 3 },
  { part: 'hub', name: 'Quick release', step: 3 },
];

const STEPS: readonly IApartStep[] = LAYERS.flatMap(({ skill: id, layer }) => {
  const skill = profile.skills.find((s) => s.id === id);
  const group = SKILL_GROUPS.find((g) => g.id === id);
  return skill && group ? [{ id, layer, title: skill.title, lines: skill.proof, color: group.color }] : [];
});

/** The wheel's take-apart: what I build, a layer of the wheel at a time. */
const TakeApart = ({ step }: { step: number }) => (
  <>
    <h2 className='sr-only'>What I build, layer by layer</h2>
    <ApartPanel label='The wheel, layer by layer' steps={STEPS} parts={PARTS} step={step} />
  </>
);

export default TakeApart;
