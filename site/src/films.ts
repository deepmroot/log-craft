import { QUESTION_URL } from './site'

export type Film = {
  key: string
  title: string
  kind: string
  length: string
  aspect?: 'video' | 'square' | 'vertical'
  blurb: string
  poster: string
  video?: string
  href?: string
  credit: string
  ai?: string
}

export const FILMS: Film[] = [
  {
    key: 'launch',
    title: 'log-craft: Made by you',
    kind: 'Launch film',
    length: '0:46',
    aspect: 'video',
    poster: '/media/madeByYou.jpg',
    video: '/media/madeByYou.mp4',
    blurb: 'Chalk scribbles over 8mm archive, VHS tears, CRT glass and film burns, cut shot for shot to a hand-drawn launch grammar. Every effect is log-craft\'s own, running in EffectCraft.',
    credit: 'Archive: "On Guard! The Story of SAGE" (1956) and "ESS" (1965), Prelinger Archives, public domain; Alan Turing aged 16, Wikimedia Commons, public domain; "Metropole morning city mist", Pixabay. Effects: log-craft fx (VHS built on ntsc-rs; transitions after gl-transitions, MIT). Voice and music: AI-generated with ElevenLabs.',
  },
  {
    key: 'reaRemake',
    title: 'REA remake: a brand film, rebuilt by Codex',
    kind: 'Reverse engineering',
    length: '0:07',
    aspect: 'video',
    poster: '/media/reaRemake.jpg',
    video: '/media/reaRemake.mp4',
    blurb: 'Codex on gpt-6.3-astra took a 7-second brand film apart with REA, rebuilt its form for log-craft frame for frame (30 pictures, 29 cuts on a slowing chord), then rated its own work: structure 100/100, measured 68/100.',
    credit: 'log-craft mark and drawings; archive from Prelinger Archives (public domain); sound synthesised. Form after @0xBenniee on X; none of the original footage, logos or audio is used.',
  },
  {
    key: 'logCyberpsycho',
    title: 'Log: the launch film (Cyberpsycho drop)',
    kind: 'EffectCraft · CRT & Glitch',
    length: '0:16',
    aspect: 'video',
    poster: '/media/logCyberpsycho.jpg',
    video: '/media/logCyberpsycho.mp4',
    blurb: 'The drop: 12-step cyberpsycho progression, glitch-cutting on the beat with eye echo, red seed-path lines, negative-space CRT type and thermogram flashes.',
    credit: 'Built in EffectCraft with ListeningKit motion templates & skills (cyberpsycho-cut, eye-echo, crt-vhs-look, glitch-cut-transitions).',
  },
  {
    key: 'netflixTrailer',
    title: 'Netflix-trailer launch framework',
    kind: 'EffectCraft · 1:1 Trailer',
    length: '0:44',
    aspect: 'square',
    poster: '/media/netflixTrailer.jpg',
    video: '/media/netflixTrailer.mp4',
    blurb: 'Measured frame by frame: word-by-word bloom on the voice-over, cream flash frames on the cuts, exposure ramps into every flash, B&W opening turning into muted teal/cream.',
    credit: 'Built headlessly via log-craft template netflixTrailer (JSON timeline -> EffectCraft .ecproj + validator).',
  },
  {
    key: 'logHermes',
    title: 'Log × Hermes Agent (Anime noir cut)',
    kind: 'EffectCraft · Genre-swap',
    length: '0:10',
    aspect: 'video',
    poster: '/media/logHermes.jpg',
    video: '/media/logHermes.mp4',
    blurb: 'Locked-camera genre-swap match cuts and collage cut-ups with negative-space typography under the CRT emulator.',
    credit: 'Built in EffectCraft using locked-image-generations, crt-negative-space-type, and grade-and-thermal-cuts skills.',
  },
  {
    key: 'streamerGaming',
    title: 'Streamer gaming vertical (9:16)',
    kind: 'EffectCraft · Gaming vertical',
    length: '0:37',
    aspect: 'vertical',
    poster: '/media/streamerGaming.jpg',
    video: '/media/streamerGaming.mp4',
    blurb: 'Word-by-word cuts between webcam, gameplay and split screen with J-cuts, whip pans, rounded PiP boxes, SFC Signsmith captions, SFX on every move and an exposure loop ending.',
    credit: 'Built via log-craft template streamerVertical (22-rule automated validator + chunked renderer).',
  },
  {
    key: 'streamerIrl',
    title: 'IRL multi-speaker vertical (9:16)',
    kind: 'EffectCraft · IRL vertical',
    length: '0:42',
    aspect: 'vertical',
    poster: '/media/streamerIrl.jpg',
    video: '/media/streamerIrl.mp4',
    blurb: 'Handheld street clip with four speakers: intro tile-wall zoom onto the first speaker, MediaPipe lip-gap speaker tracking, CLIP face identity join, and 0.2s whip pans between faces.',
    credit: 'Built via log-craft template streamerIrl (irl_faces.py + irl_build.py + 22-rule validator).',
  },
  {
    key: 'reaLooksmax',
    title: '/rea-looksmaxxing',
    kind: 'EffectCraft · Halftone & Type',
    length: '0:07',
    aspect: 'video',
    poster: '/media/reaLooksmax.jpg',
    video: '/media/reaLooksmax.mp4',
    blurb: 'Neon handwritten cv-bluekey type over halftone cut-outs, kinetic stickers and dithered gradients.',
    credit: 'Built with ListeningKit EffectCraft templates (cvBluekey, ditherGradientBackground, typewriterOvershoot).',
  },
  {
    key: 'question',
    title: 'The Question',
    kind: 'Archive documentary',
    length: '3:31',
    aspect: 'video',
    poster: '/media/questionPoster.jpg',
    href: QUESTION_URL,
    blurb: 'Seventy years of asking whether a machine can think, told in archive film, one-take narration and a heartbeat score. Published on Deep Archive Films.',
    credit: 'Narration: ElevenLabs. Footage: public-domain and Creative Commons archives, credited on YouTube.',
  },
  {
    key: 'particle',
    title: 'Particle spot',
    kind: 'Launch spot',
    length: '0:30',
    aspect: 'video',
    poster: '/media/particlePreview.jpg',
    video: '/media/particlePreview.mp4',
    blurb: 'A particle look rebuilt from a reference with log-craft reverse: dots, a converging globe and half-beat cuts.',
    credit: 'Music: "Dark Matter" by Eddy J, CC BY 3.0. Footage: Pixabay.',
  },
  {
    key: 'demo',
    title: 'The first bug was alive',
    kind: 'The bundled demo',
    length: '0:28',
    aspect: 'video',
    poster: '/media/demoPreview.jpg',
    video: '/media/demoPreview.mp4',
    blurb: 'The moth in the Harvard Mark II log, 1947. Ships with the repo and renders offline in about 80 seconds: log-craft demo.',
    credit: 'On Guard! (1956), Prelinger, public domain. US Navy photo, public domain. "Mystical Horror Trailer" by Soundrider, CC BY 3.0. Voice: Kokoro.',
  },
]
