import { Suspense, useEffect, useState } from 'react';
// the base sheet goes first, so every section's own rules override it
import './journey.scss';
import { automationById, projectById, projectBySlug } from '../site/data';
import { lazyOrNothing } from '../site/lazy';
import { track } from '../site/track';
import Nav from './sections/Nav';
import Hero from './sections/Hero';
import Drive from './lap/Drive';
import PitStop from './finish/PitStop';
import Debrief from './finish/Debrief';
import Stints from './finish/Stints';
import Driver from './finish/Driver';
import Garage from './finish/Garage';
import CarApart from './car/CarApart';
import PitLane from './finish/PitLane';
import Footer from './finish/Footer';
import './finish/finish.scss';

// framer-motion only ships with the project story, so it is fetched on idle instead of blocking first paint
const loadModal = () => import('../site/sections/ModalLayer');
const ModalLayer = lazyOrNothing(loadModal);
// an automation's interactive board, opened from /automations/ through /?lab=<id>
const WorkflowLab = lazyOrNothing(() => import('../site/sections/WorkflowLab'));

/** The race journey at /race/: the wheel, the lights, the lap, the flag and the finish. */
const Site = () => {
  const [openId, setOpenId] = useState<string>();
  const [modalOn, setModalOn] = useState(false);
  const [labId, setLabId] = useState<string>();
  const project = openId ? projectById(openId) : undefined;

  const open = (id: string) => {
    track('select_content', { content_type: 'project', content_id: id });
    setModalOn(true);
    setOpenId(id);
  };

  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 200));
    idle(() => void loadModal().catch(() => undefined));
  }, []);

  // /?project=<slug> brings the static project pages back into the story, /?lab=<id> opens an automation's board
  useEffect(() => {
    const query = new URLSearchParams(location.search);
    const slug = query.get('project');
    const lab = query.get('lab');
    if (!slug && !lab) return;
    history.replaceState(history.state, '', location.pathname + location.hash);
    const id = lab ?? projectBySlug(slug ?? '')?.id;
    if (!id) return;
    if (automationById(id)) setLabId(id);
    else if (projectById(id)) {
      setModalOn(true);
      setOpenId(id);
    }
  }, []);

  return (
    <div className='site'>
      <Nav />
      <main>
        <Hero />
        <Drive />
        <PitStop />
        <Debrief />
        <Stints />
        <Driver />
        <Garage onOpen={open} />
        <CarApart />
        <PitLane />
      </main>
      <Footer />
      {modalOn && (
        <Suspense fallback={null}>
          <ModalLayer project={project} onNavigate={open} onClose={() => setOpenId(undefined)} />
        </Suspense>
      )}
      {labId && (
        <Suspense fallback={null}>
          <WorkflowLab key={labId} id={labId} onClose={() => setLabId(undefined)} />
        </Suspense>
      )}
    </div>
  );
};

export default Site;
