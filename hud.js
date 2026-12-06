// Dano de cada acerto, em porcentagem da vida máxima
const HIT_DAMAGE_PERCENT = 10;
const SHIELDED_HIT_DAMAGE_PERCENT = 1;

// Cria a vida do player e a barra de HP da interface; chama onDeath quando a vida chega a zero
export function createPlayerHealth({ maxHealth = 100, onDeath, onDamage }) {
    const bar = document.getElementById('hp-bar');
    const fill = document.getElementById('hp-fill');
    const lag = document.getElementById('hp-lag');
    const flash = document.getElementById('damage-flash');

    let health = maxHealth;
    let flashTimeout = null;

    // modo de invencibilidade (debug): guarda a vida de antes para devolvê-la ao desligar
    let invincible = false;
    let healthBeforeInvincibility = maxHealth;

    // Redesenha a barra: largura proporcional à vida e cor indo do verde (cheia) ao vermelho (vazia);
    // no modo invencível a cor vem do CSS (dourado com brilho)
    function updateBar() {
        const ratio = health / maxHealth;
        const percent = `${ratio * 100}%`;
        bar.classList.toggle('invincible', invincible);
        fill.style.width = percent;
        fill.style.background = invincible ? '' : `hsl(${ratio * 120}, 75%, 45%)`;
        // a faixa clara acompanha com atraso (transição no CSS), mostrando quanto foi perdido
        lag.style.width = percent;
    }

    // Pisca a borda da tela: vermelho para dano normal, azul quando o escudo segurou o golpe
    // e dourado quando o acerto foi ignorado pelo modo invencível
    function showFlash(kind) {
        flash.classList.toggle('shielded', kind === 'shielded');
        flash.classList.toggle('invincible', kind === 'invincible');
        flash.classList.add('visible');
        clearTimeout(flashTimeout);
        flashTimeout = setTimeout(() => flash.classList.remove('visible'), 120);
    }

    // Aplica um acerto de projétil: tira 10% da vida máxima, ou só 1% se o escudo estiver ativo
    // (no modo invencível o acerto é só sinalizado, sem tirar vida)
    function takeHit(shielded) {
        if (isDead()) return;

        if (invincible) {
            showFlash('invincible');
            return;
        }

        const percent = shielded ? SHIELDED_HIT_DAMAGE_PERCENT : HIT_DAMAGE_PERCENT;
        health = Math.max(0, health - maxHealth * percent / 100);
        if (onDamage) onDamage();
        updateBar();
        showFlash(shielded ? 'shielded' : 'normal');

        if (isDead() && onDeath) onDeath();
    }

    // Diz se a vida do player acabou
    function isDead() {
        return health <= 0;
    }

    // Liga/desliga o modo invencível (debug): ao ligar, enche a barra; ao desligar, volta à vida de antes
    function toggleInvincibility() {
        if (isDead()) return;

        invincible = !invincible;
        if (invincible) {
            healthBeforeInvincibility = health;
            health = maxHealth;
        } else {
            health = healthBeforeInvincibility;
        }
        updateBar();
    }

    // Diz se o modo invencível está ligado
    function isInvincible() {
        return invincible;
    }

    // Devolve a vida atual em porcentagem (0 a 100)
    function getPercent() {
        return health / maxHealth * 100;
    }

    updateBar();

    return { takeHit, isDead, getPercent, toggleInvincibility, isInvincible };
}

// Formata um tempo em segundos como "m:ss"
export function formatTime(seconds) {
    const minutes = Math.floor(seconds / 60);
    const rest = Math.floor(seconds % 60).toString().padStart(2, '0');
    return `${minutes}:${rest}`;
}

// Mostra a tela de fim de jogo (morte ou vitória) com um botão que reinicia o jogo
export function showEndScreen({ variant, title, message, details = [] }) {
    const screen = document.getElementById('end-screen');
    document.getElementById('end-title').textContent = title;
    document.getElementById('end-message').textContent = message;

    const list = document.getElementById('end-details');
    list.replaceChildren(...details.map((text) => {
        const item = document.createElement('li');
        item.textContent = text;
        return item;
    }));

    screen.classList.remove('death', 'victory');
    screen.classList.add(variant, 'visible');

    const button = document.getElementById('restart-button');
    button.onclick = restartGame;
    button.focus();
}

// Reinicia o jogo recarregando a página, o que volta todo o estado (castelo, chaves, inimigos) ao início
function restartGame() {
    window.location.reload();
}
