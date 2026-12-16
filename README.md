# LE2NY Party 🎄🎳

Jeux de Noël façon Wii Sports : l'écran du Mac affiche le jeu, les téléphones des invités deviennent les manettes (capteurs de mouvement).

## Jouer
1. Ouvre le site sur le Mac (branché à la télé si possible).
2. Chaque joueur scanne le QR code, crée son perso et accepte l'accès aux mouvements.
3. Lance la partie depuis le Mac ou depuis un téléphone.

**Bowling** : ◀ ▶ pour se placer, ↺ ↻ pour viser, puis on maintient le gros bouton, on balance le bras et on lâche. Tourner le poignet au lâcher donne de l'effet.

Test sans téléphone : bouton « Ajouter un joueur clavier » (flèches, Q/D pour viser, Espace maintenu puis relâché pour lancer). Échap revient au menu.

## Installer sur Mac
- Safari : menu Fichier → « Ajouter au Dock ».
- Chrome : icône d'installation dans la barre d'adresse.

## Technique
Three.js (3D), cannon-es (physique), PeerJS (connexion téléphone ↔ Mac en WebRTC). Aucune compilation : site statique hébergé sur GitHub Pages.
