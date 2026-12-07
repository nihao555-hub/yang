import { randomUUID } from 'node:crypto';
import {
  listAccounts, createAccount, updateAccount,
  listTasks, createTask, listComments, createComment, addAction,
} from './db.js';

const accounts = listAccounts();
if (accounts.length > 0) {
  console.log('已有账号数据，跳过种子数据写入。');
  process.exit(0);
}

const a1 = createAccount({
  name: 'Luna 美妆种草',
  handle: '@luna.beauty',
  group_name: '美妆矩阵',
  persona: '25-34 岁女性，平价彩妆测评',
  notes: '主号，日更 1 条',
});
const a2 = createAccount({
  name: 'Daily Fit 健身',
  handle: '@dailyfit',
  group_name: '健身矩阵',
  persona: '健身教程 / 居家训练',
  notes: '欧美时区发布',
});
const a3 = createAccount({
  name: '毛球宠物日记',
  handle: '@fluffy.diary',
  group_name: '宠物矩阵',
  persona: '猫咪日常，治愈系',
  notes: '待登录',
});
updateAccount(a1.id, { logged_in: 1, status: 'ready', last_login_at: new Date().toISOString() });
updateAccount(a2.id, { logged_in: 1, status: 'ready', last_login_at: new Date().toISOString() });

const commentSeeds = [
  ['这个色号也太好看了吧，已加购！', '美妆'],
  ['请问敏感肌可以用吗？', '美妆'],
  ['已经跟着练了一周，真的有效果', '健身'],
  ['动作讲解好清楚，收藏了', '健身'],
  ['猫猫也太可爱了，心都化了', '宠物'],
  ['求问猫咪多大啦？', '宠物'],
  ['蹲一个详细教程', '通用'],
  ['刷到就是缘分，支持一下', '通用'],
  ['这也太治愈了，反复观看', '通用'],
  ['博主更新好快，爱了', '通用'],
];
for (const [text, category] of commentSeeds) createComment({ text, category });

const t1 = createTask({
  name: '美妆赛道日常养号',
  account_id: a1.id,
  source_type: 'hashtag',
  source_value: 'beautytok',
  watch_min: 10,
  watch_max: 25,
  like_rate: 60,
  comment_rate: 25,
  auto_comment: true,
  comment_pool: commentSeeds.filter((c) => c[1] === '美妆').map((c) => c[0]),
  daily_watch_limit: 180,
  daily_like_limit: 90,
  daily_comment_limit: 18,
  max_minutes: 90,
});
const t2 = createTask({
  name: '居家健身互动',
  account_id: a2.id,
  source_type: 'keyword',
  source_value: 'home workout',
  watch_min: 12,
  watch_max: 30,
  like_rate: 50,
  comment_rate: 20,
  auto_comment: true,
  comment_pool: commentSeeds.filter((c) => c[1] === '健身').map((c) => c[0]),
  daily_watch_limit: 150,
  daily_like_limit: 80,
  daily_comment_limit: 15,
  max_minutes: 60,
});
const t3 = createTask({
  name: '宠物治愈内容浏览',
  account_id: a3.id,
  source_type: 'foryou',
  source_value: '',
  watch_min: 8,
  watch_max: 20,
  like_rate: 70,
  comment_rate: 15,
  auto_comment: true,
  comment_pool: commentSeeds.filter((c) => c[1] === '宠物').map((c) => c[0]),
  daily_watch_limit: 120,
  daily_like_limit: 70,
  daily_comment_limit: 12,
  max_minutes: 60,
});

const titles = [
  '3 分钟通勤妆，手残党也能学会',
  '新手化妆刷具全攻略',
  '居家无器械全身训练',
  '猫咪第一次见到雪的反应',
  '一周轻断食便当合集',
  '这个滤镜参数太好用了',
  '睡前拉伸 10 分钟',
  '小猫的治愈瞬间',
];
const urls = titles.map((_, i) => `https://www.tiktok.com/@demo/video/${7400000000000000000 + i}`);

const now = new Date();
let total = 0;
for (let d = 6; d >= 0; d--) {
  for (const [acc, task, base] of [[a1, t1, 46], [a2, t2, 34], [a3, t3, 22]]) {
    const factor = 0.7 + Math.random() * 0.6;
    const watches = Math.round(base * factor) + (d === 0 ? 12 : 0);
    const likes = Math.round(watches * (0.45 + Math.random() * 0.2));
    const comments = Math.round(watches * (0.08 + Math.random() * 0.08));
    for (let i = 0; i < watches; i++) {
      const at = new Date(now);
      at.setDate(at.getDate() - d);
      at.setHours(9 + Math.floor(Math.random() * 12), Math.floor(Math.random() * 60), Math.floor(Math.random() * 60), 0);
      const idx = Math.floor(Math.random() * urls.length);
      addAction({
        account_id: acc.id, task_id: task.id, type: 'watch',
        video_url: urls[idx], video_title: titles[idx], created_at: at.toISOString(),
      });
      total++;
    }
    for (let i = 0; i < likes; i++) {
      const at = new Date(now);
      at.setDate(at.getDate() - d);
      at.setHours(9 + Math.floor(Math.random() * 12), Math.floor(Math.random() * 60), 0, 0);
      const idx = Math.floor(Math.random() * urls.length);
      addAction({
        account_id: acc.id, task_id: task.id, type: 'like',
        video_url: urls[idx], video_title: titles[idx], created_at: at.toISOString(),
      });
      total++;
    }
    for (let i = 0; i < comments; i++) {
      const at = new Date(now);
      at.setDate(at.getDate() - d);
      at.setHours(9 + Math.floor(Math.random() * 12), Math.floor(Math.random() * 60), 0, 0);
      const idx = Math.floor(Math.random() * urls.length);
      const text = commentSeeds[Math.floor(Math.random() * commentSeeds.length)][0];
      addAction({
        account_id: acc.id, task_id: task.id, type: 'comment',
        video_url: urls[idx], video_title: titles[idx], comment_text: text, created_at: at.toISOString(),
      });
      total++;
    }
  }
}

console.log(`已写入演示数据：3 个账号、${listTasks().length} 个任务、${listComments().length} 条评论素材、${total} 条互动记录。`);
