// 星云 NEBULA — 演示游戏数据（全部为虚构作品）
const games = [
  {
    id: 'starsea',
    name: '星海余烬',
    en: 'ASHES OF THE STARESEA',
    cover: 'assets/covers/starsea.webp',
    genres: ['科幻', '角色扮演', '开放世界'],
    tags: ['太空探索', '剧情丰富', '单人'],
    price: 198,
    original: 248,
    rating: 96,
    reviews: 12840,
    date: '2026-09-12',
    developer: 'Nova Forge',
    desc: '在巨大环行星的阴影下，最后一位星图绘制者独自醒来。驾驶你的飞船穿越破碎的星域，解读失落的文明遗迹，并在每一次跃迁中重新定义人类在宇宙中的位置。一个关于孤独、发现与归途的开放世界科幻史诗。'
  },
  {
    id: 'neon',
    name: '霓虹回响',
    en: 'NEON ECHO',
    cover: 'assets/covers/neon.webp',
    genres: ['动作', '赛博朋克', '冒险'],
    tags: ['高速战斗', '霓虹都市', '单人'],
    price: 88,
    original: 128,
    rating: 94,
    reviews: 8420,
    date: '2026-08-03',
    developer: 'Night Circuit',
    desc: '雨永不停歇的第七区，记忆是可以交易的货币。作为一名被抹去身份的义体信使，你将以刀锋与霓虹为笔，在摩天楼的夹缝中写下自己的名字。流畅的连招系统与电影级的追车场面，带来纯粹的赛博朋克快感。'
  },
  {
    id: 'grove',
    name: '遗忘之森',
    en: 'FORGOTTEN GROVE',
    cover: 'assets/covers/grove.webp',
    genres: ['休闲', '冒险', '独立'],
    tags: ['治愈', '探索', '解谜'],
    price: 68,
    original: 80,
    rating: 98,
    reviews: 5210,
    date: '2026-07-18',
    developer: 'Moss & Moon',
    desc: '提一盏灯，走进会发光的森林。这里没有战斗，只有会唱歌的蘑菇、藏起秘密的狐狸，以及等待被找回的童年记忆。一款适合在深夜慢慢游玩的治愈系探索游戏，每一帧都是可以永久珍藏的壁纸。'
  },
  {
    id: 'frontline',
    name: '铁血战线',
    en: 'IRON FRONTLINE',
    cover: 'assets/covers/frontline.webp',
    genres: ['动作', '射击', '策略'],
    tags: ['战术配合', '多人对战', '团队'],
    price: 148,
    original: 198,
    rating: 91,
    reviews: 21360,
    date: '2026-06-25',
    developer: 'Ironveil Studio',
    desc: '黎明的炮火撕裂城市天际线。加入一支四人战术小队，在动态战场中完成侦查、突入与撤离。真实弹道、可摧毁掩体与高度还原的指挥通讯系统，让每一次配合都决定生死。'
  },
  {
    id: 'signal',
    name: '深空信号',
    en: 'DEEP SIGNAL',
    cover: 'assets/covers/signal.webp',
    genres: ['恐怖', '独立', '解谜'],
    tags: ['生存', '氛围恐怖', '剧情'],
    price: 58,
    original: 98,
    rating: 89,
    reviews: 3980,
    date: '2026-10-30',
    developer: 'Hollow Signal',
    desc: '研究站失联的第 47 天，你收到了一段来自自己的求救信号。探查冰冷的走廊，拼凑船员们最后的日子，并找出那个不该存在的影子。没有武器，只有手电、录音机与不断逼近的恐惧。'
  },
  {
    id: 'cloudhaven',
    name: '云端牧场',
    en: 'CLOUDHAVEN',
    cover: 'assets/covers/cloudhaven.webp',
    genres: ['休闲', '模拟', '独立'],
    tags: ['建造经营', '治愈', '多人'],
    price: 0,
    original: 0,
    rating: 97,
    reviews: 18650,
    date: '2026-05-14',
    developer: 'Skyfield Games',
    desc: '在云海之上的浮空岛，建造属于你的农场。种下会发光的麦子，给绵羊起名字，邀请朋友一起看日落。没有倒计时，没有失败，只有你与这片天空。完全免费，无内购。'
  }
];

const heroIds = ['starsea', 'neon', 'grove', 'frontline', 'signal', 'cloudhaven'];

window.NEBULA_DATA = { games, heroIds };
