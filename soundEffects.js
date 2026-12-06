function createSound(fileName) {
    const audio = new Audio(new URL(`./assets/sounds/${fileName}`, import.meta.url).href);
    audio.preload = 'auto';
    audio.volume = 0.7;
    audio.addEventListener('error', () => {
        console.error(`Failed to load sound "${fileName}".`, audio.error);
    }, { once: true });
    return audio;
}

const damageSound = createSound('Minecraft Damage - Sound Effect.ogg');
const bowShotSound = createSound('Bow Shot (Minecraft Sound) - Sound Effect for editing.ogg');
const xpOrbSound = createSound('XP Orb Sound (Minecraft) - Sound Effect for editing.ogg');
const slimeHitSound = createSound('Minecraft Zombie Hit - Sound Effect.ogg');
const slimeAttackSound = createSound('Slime Attack Nr. 2 Minecraft Sound - Sound Effect for editing.ogg');
const slimeDeathSound = createSound('Zombie Death Minecraft Sound - Sound Effect for editing.ogg');
const octopusHitSound = createSound('Enderman Hit (Nr. 1 Minecraft Sound) - Sound Effect for editing.ogg');
const octopusAttackSound = createSound('Minecraft Ender Pearl Sound Effect - Non Copyright Gaming Sound Effect SFX - NCSFX.ogg');
const octopusDeathSound = createSound('ENDERMAN DEATH SOUND.ogg');
const doorSound = createSound('AudioCleaner_Download_Minecraft Door (Open and Close) - Sound Effect (HD).mp3');
const levelUpSound = createSound('AudioCleaner_Download_Level Up (Minecraft Sound) - Sound Effect for editing.mp3');
const backgroundMusic = createSound('Official Celeste Original Soundtrack - 02 - First Steps.ogg');
const bowShotStartOffset = 0.2;
const slimeHitStartOffset = 0.2;
let backgroundMusicEnabled = true;

backgroundMusic.loop = true;
backgroundMusic.volume = 0.1;

function playSound(sound, fileName, startOffset = 0) {
    const playback = sound.paused ? sound : sound.cloneNode();
    playback.currentTime = startOffset;

    const playRequest = playback.play();
    if (playRequest) {
        playRequest.catch((error) => {
            console.error(`Failed to play sound "${fileName}".`, error);
        });
    }
}

function playDoorSound(isOpening) {
    const fileName = 'AudioCleaner_Download_Minecraft Door (Open and Close) - Sound Effect (HD).mp3';
    const playback = doorSound.paused ? doorSound : doorSound.cloneNode();
    if (playback !== doorSound) {
        playback.addEventListener('error', () => {
            console.error(`Failed to load sound "${fileName}".`, playback.error);
        }, { once: true });
    }

    const playSegment = () => {
        const duration = playback.duration;
        if (!Number.isFinite(duration) || duration <= 0) {
            console.error(`Failed to play sound "${fileName}": invalid audio duration.`);
            return;
        }

        const splitTime = duration / 2;
        const startOffset = isOpening ? 0 : splitTime;
        const endOffset = isOpening ? splitTime : duration;
        playback.currentTime = startOffset;

        const stopAtSegmentEnd = () => {
            if (playback.currentTime >= endOffset) {
                playback.pause();
                playback.removeEventListener('timeupdate', stopAtSegmentEnd);
            }
        };
        playback.addEventListener('timeupdate', stopAtSegmentEnd);

        const playRequest = playback.play();
        if (playRequest) {
            playRequest.catch((error) => {
                playback.removeEventListener('timeupdate', stopAtSegmentEnd);
                console.error(`Failed to play sound "${fileName}".`, error);
            });
        }
    };

    if (playback.readyState >= 1) {
        playSegment();
    } else {
        playback.addEventListener('loadedmetadata', playSegment, { once: true });
        playback.load();
    }
}

function startBackgroundMusic() {
    if (!backgroundMusicEnabled || !backgroundMusic.paused) return;

    const playRequest = backgroundMusic.play();
    if (playRequest) {
        playRequest.catch((error) => {
            if (error.name !== 'NotAllowedError') {
                console.error('Failed to play background music.', error);
            }
        });
    }
}

function startMusicOnKeyboardInteraction(event) {
    if (event.code !== 'KeyQ') startBackgroundMusic();
}

function removeMusicInteractionListeners() {
    window.removeEventListener('pointerdown', startBackgroundMusic);
    window.removeEventListener('keydown', startMusicOnKeyboardInteraction);
}

backgroundMusic.addEventListener('playing', removeMusicInteractionListeners, { once: true });
window.addEventListener('pointerdown', startBackgroundMusic);
window.addEventListener('keydown', startMusicOnKeyboardInteraction);
startBackgroundMusic();

export function playDamageSound() {
    playSound(damageSound, 'Minecraft Damage - Sound Effect.ogg');
}

export function playBowShotSound() {
    playSound(bowShotSound, 'Bow Shot (Minecraft Sound) - Sound Effect for editing.ogg', bowShotStartOffset);
}

export function playXpOrbSound() {
    playSound(xpOrbSound, 'XP Orb Sound (Minecraft) - Sound Effect for editing.ogg');
}

export function playSlimeHitSound() {
    playSound(slimeHitSound, 'Minecraft Zombie Hit - Sound Effect.ogg', slimeHitStartOffset);
}

export function playSlimeAttackSound() {
    playSound(slimeAttackSound, 'Slime Attack Nr. 2 Minecraft Sound - Sound Effect for editing.ogg');
}

export function playSlimeDeathSound() {
    playSound(slimeDeathSound, 'Zombie Death Minecraft Sound - Sound Effect for editing.ogg');
}

export function playOctopusHitSound() {
    playSound(octopusHitSound, 'Enderman Hit (Nr. 1 Minecraft Sound) - Sound Effect for editing.ogg');
}

export function playOctopusAttackSound() {
    playSound(octopusAttackSound, 'Minecraft Ender Pearl Sound Effect - Non Copyright Gaming Sound Effect SFX - NCSFX.ogg');
}

export function playOctopusDeathSound() {
    playSound(octopusDeathSound, 'ENDERMAN DEATH SOUND.ogg');
}

export function playDoorOpenSound() {
    playDoorSound(true);
}

export function playDoorCloseSound() {
    playDoorSound(false);
}

export function playLevelUpSound() {
    playSound(levelUpSound, 'AudioCleaner_Download_Level Up (Minecraft Sound) - Sound Effect for editing.mp3');
}

export function toggleBackgroundMusic() {
    backgroundMusicEnabled = !backgroundMusicEnabled;
    if (backgroundMusicEnabled) {
        startBackgroundMusic();
    } else {
        backgroundMusic.pause();
    }
}
