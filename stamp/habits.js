/* 用户开了哪些习惯、各自叫什么：打卡页（index.html）和设置页（settings.html）共用，存在这台手机的 localStorage 里。
   on 开着的类别（顺序就是日程里、底下按钮的顺序）  nm 每一类用户写的习惯名（没写用这一类的默认名）  cur 碰一下打哪一个（预览里最近点的那个） */
window.Habits = (function () {
  const KEY = 'nfc-habits-v10', DEF = { on: ['word', 'study', 'water', 'sleep'], nm: {}, cur: 'word' };
  const TM = { study: '20:00', word: '07:40', draw: '21:00', sleep: '23:00', water: '10:00', read: '22:00', sport: '18:30', pill: '08:30', life: '07:00' };   // 日程里放在几点（演示用）
  const cat = id => (Sticker.cats || []).find(c => c.id === id);
  function get() { let d = null; try { d = JSON.parse(localStorage.getItem(KEY)) } catch (e) {}
    d = d && Array.isArray(d.on) ? d : JSON.parse(JSON.stringify(DEF)); d.nm = d.nm || {}; d.on = d.on.filter(cat); if (!cat(d.cur)) d.cur = d.on[0] || 'word'; return d }
  function set(d) { try { localStorage.setItem(KEY, JSON.stringify(d)) } catch (e) {} }
  const name = (d, id) => ((d.nm[id] || '').trim() || cat(id).def);
  return { get, set, cat, name, TM, KEY };
})();
