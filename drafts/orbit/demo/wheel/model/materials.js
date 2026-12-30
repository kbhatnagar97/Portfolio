// The wheel's finishes, shared by every layer so the baked layers stay a few draws each.
import { MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Vector2 } from 'three';
import { carbonTextures, knurlNormal, siliconeNormal } from './textures.js';
const WEAVE = 1 / 34; // one weave tile per 34 mm of the fine twill
const FRAME_WEAVE = 1 / 46; // the frame's tows are broad enough to count
export const createMaterials = (anisotropy) => {
    const af = Math.min(8, anisotropy);
    const twill = carbonTextures(af);
    const frame = carbonTextures(af, true);
    for (const t of Object.values(twill))
        t.repeat.set(WEAVE, WEAVE);
    for (const t of Object.values(frame))
        t.repeat.set(FRAME_WEAVE, FRAME_WEAVE);
    const grain = siliconeNormal();
    const knurl = knurlNormal();
    return {
        /** The frame's lacquered, flecked weave. */
        frame: new MeshPhysicalMaterial({
            map: frame.map,
            roughness: 0.4,
            roughnessMap: frame.roughnessMap,
            metalness: 0.15,
            clearcoat: 1,
            clearcoatRoughness: 0.06,
            anisotropy: 0.3,
            anisotropyMap: frame.anisotropyMap,
            envMapIntensity: 1.15,
        }),
        /** The rear shell's finer weave. */
        twill: new MeshPhysicalMaterial({
            color: 0x9b9da2,
            map: twill.map,
            roughness: 0.5,
            roughnessMap: twill.roughnessMap,
            metalness: 0.1,
            clearcoat: 0.6,
            clearcoatRoughness: 0.2,
            anisotropy: 0.25,
            anisotropyMap: twill.anisotropyMap,
            envMapIntensity: 0.9,
        }),
        insert: new MeshStandardMaterial({ color: 0x25272b, roughness: 0.62, metalness: 0.1, normalMap: grain, normalScale: new Vector2(0.12, 0.12), envMapIntensity: 0.85 }),
        plastic: new MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.42, metalness: 0.2, envMapIntensity: 0.95 }),
        bezel: new MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.46, metalness: 0.3, envMapIntensity: 0.9 }),
        lampHousing: new MeshStandardMaterial({ color: 0x4a4d54, roughness: 0.5, metalness: 0.1, envMapIntensity: 0.8 }),
        /** The hand's part of the grips, and the harder lower sleeves. */
        silicone: new MeshStandardMaterial({ color: 0x232427, roughness: 0.66, normalMap: grain, normalScale: new Vector2(0.3, 0.3), envMapIntensity: 0.85 }),
        sleeve: new MeshStandardMaterial({ color: 0x101113, roughness: 0.4, normalMap: grain, normalScale: new Vector2(0.15, 0.15), envMapIntensity: 0.95 }),
        knob: new MeshStandardMaterial({ color: 0x141518, roughness: 0.45, metalness: 0.5, normalMap: knurl, normalScale: new Vector2(0.7, 0.7), envMapIntensity: 1 }),
        steel: new MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.28, metalness: 1, envMapIntensity: 1.1 }),
        anodised: new MeshPhysicalMaterial({ color: 0x1b1d21, roughness: 0.32, metalness: 0.7, clearcoat: 0.6, clearcoatRoughness: 0.12, envMapIntensity: 1.6 }),
        lens: new MeshPhysicalMaterial({ color: 0xc9ced6, roughness: 0.08, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.3 }),
        red: new MeshPhysicalMaterial({ color: 0xc41408, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
        white: new MeshStandardMaterial({ color: 0xeceff3, roughness: 0.55 }),
        gold: new MeshStandardMaterial({ color: 0xd8a545, roughness: 0.3, metalness: 1 }),
        chip: new MeshStandardMaterial({ color: 0x15171a, roughness: 0.55, metalness: 0.1 }),
        socket: new MeshBasicMaterial({ color: 0x020203 }),
    };
};
