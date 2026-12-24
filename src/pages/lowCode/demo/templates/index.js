// 场景模板注册表：模板面板只读这里的元信息，真正套用时才调用 create()
import { createEmptyPage } from '../empty-page';
import { createCampaignPage } from './campaign';
import { createDashboardPage } from './dashboard';
import { createFormPage } from './form';
import { createProfilePage } from './profile';

export const TEMPLATES = [
  {
    id: 'campaign',
    title: '活动落地页',
    desc: '标题、卖点与报名按钮，报名后自动切换成功态。',
    tags: ['营销', '转化'],
    badge: '推荐',
    cover: 'hero',
    create: createCampaignPage,
  },
  {
    id: 'dashboard',
    title: '数据看板',
    desc: '指标卡、趋势图与明细表，一屏看清关键数据。',
    tags: ['数据', '图表'],
    badge: '高频',
    cover: 'dashboard',
    create: createDashboardPage,
  },
  {
    id: 'form',
    title: '报名表单',
    desc: '带校验的表单项与提交成功态，可直接接动作。',
    tags: ['表单', '收集'],
    badge: '实用',
    cover: 'form',
    create: createFormPage,
  },
  {
    id: 'profile',
    title: '个人主页',
    desc: '头像、简介与可展开的项目列表，适合做介绍页。',
    tags: ['展示', '个人'],
    badge: '轻量',
    cover: 'profile',
    create: createProfilePage,
  },
  {
    id: 'blank',
    title: '空白页面',
    desc: '从一张白纸开始，只保留页面根节点。',
    tags: ['空白'],
    badge: '',
    cover: 'blank',
    create: createEmptyPage,
  },
];

export function findTemplate(id) {
  return TEMPLATES.find((item) => item.id === id) || null;
}
