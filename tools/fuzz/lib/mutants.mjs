// Mutantes de VALIDAÇÃO do fuzzer: injetados só na página (init script), nunca no código-fonte do jogo (o servidor de desenvolvimento é
// compartilhado com outras frentes). Reproduzem bugs reais para provar que as regras os acham. Uso: `--mutant <nome>`.
export const MUTANTS = {
  // (b) ponteiro sob a janela: desfaz o "cursor sempre no topo" de MissionScene.updateCursor (o código antigo deixava o sprite onde estava)
  "cursor-under-window": `(() => {
    const iv = setInterval(() => {
      const m = window.__mission;
      if (!m || m.__mut || !m.ready) return;
      m.__mut = true;
      const orig = m.updateCursor.bind(m);
      m.updateCursor = function (now) {
        const idx0 = this.root.children.indexOf(this.cursor);
        orig(now);
        const kids = this.root.children;
        if (idx0 >= 0 && idx0 < kids.length - 1 && kids.indexOf(this.cursor) === kids.length - 1) this.root.addChildAt(this.cursor, idx0);
      };
    }, 50);
  })();`,
  // (a) Heal escolhida + ALGUÉM FERIDO: a ordem de ataque vira 'none' (o mago deveria curar, não ficar parado). Com todos de vida cheia o original também
  // deixa o mago parado (exe 0x56b059; sim/spellattack.ts "stop"), então esse caso é ignorado pelas regras (rules.mjs healChosenAndAllHealthy).
  "heal-stop": `(() => {
    const iv = setInterval(() => {
      const m = window.__mission;
      if (!m || m.__mut || !m.ready) return;
      m.__mut = true;
      const w = m.world, step = w.step.bind(w);
      w.step = function () {
        const h = m.hero;
        if (h.order.type === 'attack' && h.selectedSpell && String(h.spells.find(s => s.id === h.selectedSpell)?.kind) === 'heal'
            && w.units.some(u => w.isFriend(h, u) && u.active && u.alive && u.hp < u.maxHp)) { w.command(h, { type: 'none' }); w.stop(h); }
        return step();
      };
    }, 50);
  })();`,
};
