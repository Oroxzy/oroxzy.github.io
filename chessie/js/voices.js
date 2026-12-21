// Die Stimmen, unter denen man wählen kann; die erste ist die Vorgabe. label: so heisst sie in der Auswahl;
// folder: Aufnahmen samt manifest.json; hello: damit stellt sich die Stimme vor, sobald man sie wählt. Womit ElevenLabs
// sie spricht, steht unter demselben id in tools/stimme.json
export const VOICES = [
  { id: 'victoria', name: 'Victoria', label: 'Sanfte Victoria', folder: 'voice/de/', hello: 'Hallo, ich bin Victoria.' },
  { id: 'oswald', name: 'Oswald', label: 'Alter Oswald', folder: 'voice/de-oswald/', hello: 'Hallo, ich bin Oswald.' },
];
