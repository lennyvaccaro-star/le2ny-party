// Données partagées entre l'écran Mac et les manettes
export const PEER_PREFIX = 'le2nyparty-v1-';

export const PLAYER_COLORS = ['#e63946', '#2a9d8f', '#f4a261', '#7b61ff'];

export const AVATAR = {
  skins: ['#f6d7c3', '#eac09a', '#c99a6e', '#9a6b45', '#6b4428', '#4a2d1a'],
  shirts: ['#e63946', '#1d7a46', '#2f6fde', '#f4c430', '#ffffff', '#222222', '#ff7ab8', '#7b61ff'],
  hairColors: ['#1b1b1b', '#5a3a22', '#a5672f', '#e6c27a', '#d9d9d9', '#c0392b'],
  hairs: [
    { id: 'court', label: 'Court' },
    { id: 'long', label: 'Long' },
    { id: 'pics', label: 'En pics' },
    { id: 'chignon', label: 'Chignon' },
    { id: 'chauve', label: 'Chauve' },
  ],
  hands: [
    { id: 'droite', label: 'Droitier' },
    { id: 'gauche', label: 'Gaucher' },
  ],
  hats: [
    { id: 'aucun', label: 'Aucun' },
    { id: 'pere-noel', label: 'Bonnet Père Noël' },
    { id: 'renne', label: 'Bois de renne' },
    { id: 'lutin', label: 'Chapeau de lutin' },
    { id: 'couronne', label: 'Couronne' },
  ],
};

export function randomAvatar() {
  const p = (a) => a[Math.floor(Math.random() * a.length)];
  return {
    skin: p(AVATAR.skins),
    shirt: p(AVATAR.shirts),
    hairColor: p(AVATAR.hairColors),
    hair: p(AVATAR.hairs).id,
    hat: p(AVATAR.hats).id,
    hand: 'droite',
  };
}

export function makeRoomCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = '';
  for (let i = 0; i < 4; i++) s += letters[Math.floor(Math.random() * letters.length)];
  return s;
}
