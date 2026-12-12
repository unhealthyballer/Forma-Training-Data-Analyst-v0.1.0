import type { CoreSportId } from '@/types/health';
import type { ExerciseItem } from '@/types/plan';

function make(
  id: string,
  sportId: CoreSportId,
  nameZh: string,
  phase: ExerciseItem['phase'],
  category: ExerciseItem['category'],
  opts: Partial<ExerciseItem> & Pick<ExerciseItem, 'defaultSets' | 'workSecPerSet' | 'restSecBetweenSets' | 'repGuide' | 'effortRange' | 'cue'>
): ExerciseItem {
  return {
    id,
    sportId,
    nameZh,
    phase,
    category,
    minLevel: opts.minLevel ?? 'beginner',
    equipment: opts.equipment ?? ['自重'],
    highImpactLower: opts.highImpactLower ?? false,
    valsalvaRisk: opts.valsalvaRisk ?? false,
    contraindicatedInjuries: opts.contraindicatedInjuries ?? [],
    lowImpactAltName: opts.lowImpactAltName,
    unilateral: opts.unilateral ?? false,
    defaultSets: opts.defaultSets,
    workSecPerSet: opts.workSecPerSet,
    restSecBetweenSets: opts.restSecBetweenSets,
    repGuide: opts.repGuide,
    effortRange: opts.effortRange,
    cue: opts.cue,
  };
}

export const EXERCISE_LIBRARY: ExerciseItem[] = [
  // ==================== 1. 健身 (Strength) ====================
  make('str_wu_1', 'strength', '动态髋肩关节活动', 'warmup', 'mobility', {
    defaultSets: 2, workSecPerSet: 90, restSecBetweenSets: 15, repGuide: '2 轮 × 90 秒', effortRange: '2–3 / 10',
    cue: '猫牛式、世界最伟大拉伸与绕肩，动作舒展不憋气',
  }),
  make('str_wu_2', 'strength', '弹力带臀中肌激活与空杆热身', 'warmup', 'mobility', {
    equipment: ['弹力带'], defaultSets: 2, workSecPerSet: 60, restSecBetweenSets: 20, repGuide: '2 组 × 12 次', effortRange: '3 / 10',
    cue: '轻重量先找到发力感与核心绷紧',
  }),
  make('str_m_1', 'strength', '杯式深蹲 / 杠铃深蹲', 'main', 'strength', {
    equipment: ['哑铃', '杠铃'], valsalvaRisk: true, contraindicatedInjuries: ['knee', 'lower_back'],
    lowImpactAltName: '箱式徒手/轻哑铃半蹲', defaultSets: 4, workSecPerSet: 45, restSecBetweenSets: 90,
    repGuide: '4 组 × 8–10 次', effortRange: '6–7 / 10', cue: '膝盖对准脚尖，下放控制 2 秒，起身呼气',
  }),
  make('str_m_2', 'strength', '哑铃 / 杠铃平板卧推', 'main', 'strength', {
    equipment: ['哑铃', '杠铃'], valsalvaRisk: true, contraindicatedInjuries: ['shoulder', 'wrist_elbow'],
    lowImpactAltName: '上斜哑铃轻重量推胸', defaultSets: 4, workSecPerSet: 45, restSecBetweenSets: 90,
    repGuide: '4 组 × 8–12 次', effortRange: '6–7 / 10', cue: '肩胛下沉收紧，手肘呈 45° 自然下落',
  }),
  make('str_m_3', 'strength', '罗马尼亚硬拉 (RDL)', 'main', 'strength', {
    equipment: ['哑铃', '杠铃'], valsalvaRisk: true, contraindicatedInjuries: ['lower_back', 'hamstring'],
    lowImpactAltName: '仰卧臀桥（双腿/单腿）', defaultSets: 3, workSecPerSet: 45, restSecBetweenSets: 90,
    repGuide: '3 组 × 8–10 次', effortRange: '6–7 / 10', cue: '屈髋后推臀部，背部平直，感受大腿后侧拉伸',
  }),
  make('str_m_4', 'strength', '单臂哑铃划船', 'main', 'strength', {
    equipment: ['哑铃'], unilateral: true, contraindicatedInjuries: ['lower_back', 'wrist_elbow'],
    lowImpactAltName: '坐姿弹力带划船', defaultSets: 3, workSecPerSet: 35, restSecBetweenSets: 60,
    repGuide: '3 组 × 每侧 10–12 次', effortRange: '6–7 / 10', cue: '把哑铃拉向髋部，不要耸肩代偿',
  }),
  make('str_m_5', 'strength', '保加利亚分腿蹲', 'main', 'strength', {
    equipment: ['哑铃'], unilateral: true, minLevel: 'intermediate', contraindicatedInjuries: ['knee', 'ankle'],
    lowImpactAltName: '靠墙静蹲（无痛角度）', defaultSets: 3, workSecPerSet: 40, restSecBetweenSets: 75,
    repGuide: '3 组 × 每侧 8–10 次', effortRange: '7–8 / 10', cue: '前脚全掌稳踩地面，骨盆保持水平不晃动',
  }),
  make('str_m_6', 'strength', '抗旋转核心支撑 / 农夫行走', 'main', 'conditioning', {
    equipment: ['哑铃', '弹力带'], unilateral: true, defaultSets: 3, workSecPerSet: 35, restSecBetweenSets: 45,
    repGuide: '3 组 × 每侧 35 秒', effortRange: '5–6 / 10', cue: '保持身体直立不侧倾，正常均匀呼吸',
  }),
  make('str_cd_1', 'strength', '胸背与下肢静态拉伸', 'cooldown', 'recovery', {
    defaultSets: 2, workSecPerSet: 90, restSecBetweenSets: 15, repGuide: '每部位 2 组 × 30 秒', effortRange: '1–2 / 10',
    cue: '保持轻微牵拉感，不弹震、不憋气',
  }),
  make('str_cd_2', 'strength', '泡沫轴放松与慢呼吸', 'cooldown', 'recovery', {
    defaultSets: 1, workSecPerSet: 180, restSecBetweenSets: 0, repGuide: '3 分钟放松', effortRange: '1 / 10',
    cue: '呼气比吸气更长，帮助心率平稳回落',
  }),

  // ==================== 2. HYROX ====================
  make('hyx_wu_1', 'hyrox', '轻松慢跑 + 动态关节热身', 'warmup', 'mobility', {
    defaultSets: 1, workSecPerSet: 300, restSecBetweenSets: 0, repGuide: '5 分钟逐步升温', effortRange: '2–3 / 10',
    cue: '先慢跑 3 分钟，再做弓步转体与绕肩',
  }),
  make('hyx_wu_2', 'hyrox', '渐进加速跑与核心激活', 'warmup', 'mobility', {
    defaultSets: 2, workSecPerSet: 60, restSecBetweenSets: 20, repGuide: '2 轮激活', effortRange: '3–4 / 10',
    cue: '唤醒跑步节奏与核心稳定',
  }),
  make('hyx_m_1', 'hyrox', 'HYROX 比赛节奏 1km 间歇跑', 'main', 'conditioning', {
    highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle'],
    lowImpactAltName: '划船机 / 骑行机 4 分钟节奏段', defaultSets: 3, workSecPerSet: 270, restSecBetweenSets: 90,
    repGuide: '3 组 × 1000m（或 4.5 分钟）', effortRange: '6–7 / 10', cue: '配速稳在略微吃力但能维持节奏，不前快后崩',
  }),
  make('hyx_m_2', 'hyrox', '滑雪机 / 划船机有氧间歇', 'main', 'conditioning', {
    equipment: ['滑雪机/划船机'], contraindicatedInjuries: ['lower_back', 'shoulder'],
    lowImpactAltName: '固定单车 3 分钟稳态骑行', defaultSets: 4, workSecPerSet: 150, restSecBetweenSets: 60,
    repGuide: '4 组 × 500m（约 2.5 分钟）', effortRange: '6–7 / 10', cue: '髋部发力带动手臂，保持稳定桨频',
  }),
  make('hyx_m_3', 'hyrox', '推雪橇 / 阻力斜坡推走', 'main', 'strength', {
    equipment: ['雪橇/跑步机'], valsalvaRisk: true, contraindicatedInjuries: ['knee', 'lower_back'],
    lowImpactAltName: '轻负重斜坡快走', defaultSets: 4, workSecPerSet: 50, restSecBetweenSets: 75,
    repGuide: '4 组 × 25 米', effortRange: '7–8 / 10', cue: '身体前倾约 45°，小步高频稳步推进',
  }),
  make('hyx_m_4', 'hyrox', '农夫提重行走', 'main', 'strength', {
    equipment: ['哑铃', '壶铃'], contraindicatedInjuries: ['wrist_elbow', 'lower_back'],
    lowImpactAltName: '轻哑铃原地核心提重站立', defaultSets: 4, workSecPerSet: 60, restSecBetweenSets: 60,
    repGuide: '4 组 × 50 米（约 60 秒）', effortRange: '6–7 / 10', cue: '挺胸沉肩，步幅紧凑不左右摇晃',
  }),
  make('hyx_m_5', 'hyrox', '负重箭步蹲行走', 'main', 'strength', {
    equipment: ['沙袋/哑铃'], minLevel: 'intermediate', highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle'],
    lowImpactAltName: '无负重原地后撤箭步蹲', defaultSets: 3, workSecPerSet: 60, restSecBetweenSets: 60,
    repGuide: '3 组 × 20 步', effortRange: '7 / 10', cue: '后膝轻点缓冲不砸地，躯干保持直立',
  }),
  make('hyx_m_6', 'hyrox', '波比跳分解 + 药球砸球/墙球', 'main', 'power', {
    equipment: ['药球'], highImpactLower: true, contraindicatedInjuries: ['knee', 'shoulder', 'lower_back'],
    lowImpactAltName: '无跳跃迈步波比 + 轻药球深蹲推举', defaultSets: 3, workSecPerSet: 60, restSecBetweenSets: 60,
    repGuide: '3 组 × 12–15 次', effortRange: '7–8 / 10', cue: '用下肢蹬伸带动出球，保持呼吸节奏',
  }),
  make('hyx_cd_1', 'hyrox', '慢走降心率与下肢拉伸', 'cooldown', 'recovery', {
    defaultSets: 1, workSecPerSet: 240, restSecBetweenSets: 0, repGuide: '4 分钟整理拉伸', effortRange: '1–2 / 10',
    cue: '重点拉伸小腿、大腿前侧与臀部',
  }),
  make('hyx_cd_2', 'hyrox', '肩背放松与深呼吸', 'cooldown', 'recovery', {
    defaultSets: 1, workSecPerSet: 150, restSecBetweenSets: 0, repGuide: '2.5 分钟放松', effortRange: '1 / 10',
    cue: '缓慢腹式呼吸，让心率自然下降',
  }),

  // ==================== 3. CrossFit ====================
  make('cf_wu_1', 'crossfit', '全身动态关节热身', 'warmup', 'mobility', {
    defaultSets: 2, workSecPerSet: 90, restSecBetweenSets: 15, repGuide: '2 轮 × 90 秒', effortRange: '2–3 / 10',
    cue: '激活肩胛、胸椎、髋与脚踝活动度',
  }),
  make('cf_wu_2', 'crossfit', '空杆动作轨迹练习', 'warmup', 'skill', {
    equipment: ['杠铃/PVC管'], defaultSets: 2, workSecPerSet: 60, restSecBetweenSets: 20, repGuide: '2 组轻负荷练习', effortRange: '3 / 10',
    cue: '先保证动作路径标准，再考虑加速与加重',
  }),
  make('cf_m_1', 'crossfit', '前蹲 / 高脚杯深蹲技术组', 'main', 'strength', {
    equipment: ['杠铃', '哑铃'], valsalvaRisk: true, contraindicatedInjuries: ['knee', 'wrist_elbow'],
    lowImpactAltName: '箱式徒手深蹲', defaultSets: 4, workSecPerSet: 45, restSecBetweenSets: 90,
    repGuide: '4 组 × 6–8 次', effortRange: '6–7 / 10', cue: '保持手肘抬高、躯干直立，全程控制',
  }),
  make('cf_m_2', 'crossfit', '壶铃摆荡 / 哑铃单臂抓举', 'main', 'power', {
    equipment: ['壶铃', '哑铃'], minLevel: 'intermediate', contraindicatedInjuries: ['lower_back', 'shoulder'],
    lowImpactAltName: '双脚髋铰链臀推练习', defaultSets: 4, workSecPerSet: 40, restSecBetweenSets: 75,
    repGuide: '4 组 × 12 次', effortRange: '7 / 10', cue: '爆发力来自髋部伸展，不要靠下背硬拽',
  }),
  make('cf_m_3', 'crossfit', '引体向上 / 弹力带辅助拉背', 'main', 'strength', {
    equipment: ['单杠', '弹力带'], contraindicatedInjuries: ['shoulder', 'wrist_elbow'],
    lowImpactAltName: '仰卧吊带划船', defaultSets: 4, workSecPerSet: 40, restSecBetweenSets: 75,
    repGuide: '4 组 × 6–10 次', effortRange: '6–7 / 10', cue: '动作质量优先，不借力晃动甩肩',
  }),
  make('cf_m_4', 'crossfit', 'EMOM 每分钟复合体能（划船+俯卧撑）', 'main', 'conditioning', {
    defaultSets: 6, workSecPerSet: 40, restSecBetweenSets: 20, repGuide: '6 轮（每轮工作 40s / 休 20s）', effortRange: '7–8 / 10',
    cue: '每分钟留出至少 15 秒喘息，稳住动作不变形',
  }),
  make('cf_m_5', 'crossfit', '跳箱 / 控速踏箱练习', 'main', 'power', {
    equipment: ['跳箱'], highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle'],
    lowImpactAltName: '低箱交替踏箱（无跳跃）', defaultSets: 4, workSecPerSet: 40, restSecBetweenSets: 75,
    repGuide: '4 组 × 8–10 次', effortRange: '6–7 / 10', cue: '轻盈落地缓冲，建议逐脚下箱保护跟腱',
  }),
  make('cf_m_6', 'crossfit', '核心死虫式 + 支撑循环', 'main', 'conditioning', {
    defaultSets: 3, workSecPerSet: 50, restSecBetweenSets: 40, repGuide: '3 组 × 50 秒', effortRange: '5–6 / 10',
    cue: '下背紧贴地面不反弓，保持平稳呼吸',
  }),
  make('cf_cd_1', 'crossfit', '全身静态拉伸放松', 'cooldown', 'recovery', {
    defaultSets: 2, workSecPerSet: 90, restSecBetweenSets: 15, repGuide: '2 轮静态拉伸', effortRange: '1–2 / 10',
    cue: '重点放松胸肩、背阔肌、髋屈肌与大腿',
  }),
  make('cf_cd_2', 'crossfit', '呼吸平复整理', 'cooldown', 'recovery', {
    defaultSets: 1, workSecPerSet: 150, restSecBetweenSets: 0, repGuide: '2.5 分钟放松', effortRange: '1 / 10',
    cue: '缓慢鼻吸口呼，确认无头晕或关节刺痛',
  }),

  // ==================== 4. 跑步 (Running) ====================
  make('run_wu_1', 'running', '动态摆腿与高抬腿走', 'warmup', 'mobility', {
    defaultSets: 2, workSecPerSet: 90, restSecBetweenSets: 15, repGuide: '2 轮动态热身', effortRange: '2–3 / 10',
    cue: '脚掌落在身体重心正下方，轻快不砸地',
  }),
  make('run_wu_2', 'running', '慢跑升温过渡', 'warmup', 'conditioning', {
    defaultSets: 1, workSecPerSet: 240, restSecBetweenSets: 0, repGuide: '4 分钟慢跑', effortRange: '2–3 / 10',
    cue: '极轻松配速，能完整聊天',
  }),
  make('run_m_1', 'running', '轻松有氧连续跑（说话测试）', 'main', 'conditioning', {
    highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle'],
    lowImpactAltName: '快走 / 椭圆机轻松有氧', defaultSets: 1, workSecPerSet: 1500, restSecBetweenSets: 0,
    repGuide: '连续 25 分钟轻松跑', effortRange: '4–5 / 10', cue: '能完整说出短句、呼吸平稳，不刻意追配速',
  }),
  make('run_m_2', 'running', '有氧节奏跑（稳态耐力）', 'main', 'conditioning', {
    minLevel: 'intermediate', highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle', 'hamstring'],
    lowImpactAltName: '功率单车稳态节奏骑行', defaultSets: 2, workSecPerSet: 600, restSecBetweenSets: 120,
    repGuide: '2 组 × 10 分钟（组间慢走 2 分钟）', effortRange: '6–7 / 10', cue: '略微吃力但可控，步频轻快',
  }),
  make('run_m_3', 'running', '3 分钟快跑间歇（跑休 1:1）', 'main', 'power', {
    minLevel: 'intermediate', highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle', 'hamstring'],
    lowImpactAltName: '无冲击单车间歇（2 分钟快 / 2 分钟慢）', defaultSets: 4, workSecPerSet: 180, restSecBetweenSets: 120,
    repGuide: '4 组 × 3 分钟快跑 + 2 分钟慢走', effortRange: '7–8 / 10', cue: '每组保持均匀配速，动作变形即降速',
  }),
  make('run_m_4', 'running', '放松加速跑 (Strides)', 'main', 'skill', {
    highImpactLower: true, contraindicatedInjuries: ['hamstring', 'ankle'],
    lowImpactAltName: '原地高步频轻快小步跑', defaultSets: 4, workSecPerSet: 20, restSecBetweenSets: 60,
    repGuide: '4 组 × 20 秒轻快加速 + 60 秒慢走', effortRange: '6 / 10', cue: '逐渐加速至轻快流畅，不做咬牙全力冲刺',
  }),
  make('run_m_5', 'running', '单腿台阶稳定 + 慢速提踵', 'main', 'strength', {
    unilateral: true, contraindicatedInjuries: ['knee'], lowImpactAltName: '扶墙双腿慢速提踵',
    defaultSets: 3, workSecPerSet: 35, restSecBetweenSets: 45, repGuide: '3 组 × 每侧 10 次', effortRange: '5–6 / 10',
    cue: '骨盆保持水平，强化跑姿稳定与小腿防伤',
  }),
  make('run_m_6', 'running', '臀中肌弹力带侧向行走', 'main', 'strength', {
    equipment: ['弹力带'], defaultSets: 3, workSecPerSet: 40, restSecBetweenSets: 40,
    repGuide: '3 组 × 左右各 12 步', effortRange: '5 / 10', cue: '保持微蹲，膝盖不要内扣',
  }),
  make('run_cd_1', 'running', '慢走整理与小腿/大腿拉伸', 'cooldown', 'recovery', {
    defaultSets: 1, workSecPerSet: 300, restSecBetweenSets: 0, repGuide: '5 分钟整理拉伸', effortRange: '1–2 / 10',
    cue: '先慢走 2 分钟再拉伸小腿、大腿前后侧',
  }),
  make('run_cd_2', 'running', '足底放松与深呼吸', 'cooldown', 'recovery', {
    defaultSets: 1, workSecPerSet: 120, restSecBetweenSets: 0, repGuide: '2 分钟放松', effortRange: '1 / 10',
    cue: '轻揉足底与跟腱周围，放松小腿张力',
  }),

  // ==================== 5. 篮球 (Basketball) ====================
  make('bball_wu_1', 'basketball', '持球弓步转体 + 关节激活', 'warmup', 'mobility', {
    defaultSets: 2, workSecPerSet: 90, restSecBetweenSets: 15, repGuide: '2 轮动态激活', effortRange: '2–3 / 10',
    cue: '热身髋踝与躯干旋转，避免直接静态拉伸',
  }),
  make('bball_wu_2', 'basketball', '小步跑与低重心侧向移动', 'warmup', 'mobility', {
    defaultSets: 2, workSecPerSet: 45, restSecBetweenSets: 20, repGuide: '2 组 × 45 秒', effortRange: '3–4 / 10',
    cue: '脚步轻快落地，唤醒球场反应',
  }),
  make('bball_m_1', 'basketball', '左右手原地与行进变向运球', 'main', 'skill', {
    equipment: ['篮球'], defaultSets: 4, workSecPerSet: 60, restSecBetweenSets: 30,
    repGuide: '4 组 × 60 秒', effortRange: '4–5 / 10', cue: '降低重心、抬头看前方，先稳球再提速',
  }),
  make('bball_m_2', 'basketball', '5 点定点投篮 + 左右手上篮', 'main', 'skill', {
    equipment: ['篮球'], defaultSets: 4, workSecPerSet: 90, restSecBetweenSets: 45,
    repGuide: '4 轮投篮与脚步上篮', effortRange: '5–6 / 10', cue: '固定脚步节奏与出手弧度，疲劳时放慢保动作',
  }),
  make('bball_m_3', 'basketball', '防守滑步 + 4 点折返（1:2 间歇）', 'main', 'conditioning', {
    highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle'],
    lowImpactAltName: '原地低重心弹力带滑步（无冲刺）', defaultSets: 4, workSecPerSet: 30, restSecBetweenSets: 60,
    repGuide: '4 组 × 30 秒全力 / 60 秒慢走恢复', effortRange: '7–8 / 10', cue: '变向急停时膝盖对准脚尖，切忌膝内扣',
  }),
  make('bball_m_4', 'basketball', '侧向跨步制动回位练习', 'main', 'power', {
    unilateral: true, highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle'],
    lowImpactAltName: '单腿站立平衡控球', defaultSets: 3, workSecPerSet: 30, restSecBetweenSets: 60,
    repGuide: '3 组 × 每侧 6 次制动', effortRange: '6–7 / 10', cue: '屈髋屈膝吸收冲击，稳住 1 秒再蹬回',
  }),
  make('bball_m_5', 'basketball', '单腿落地缓冲 + 轻药球过顶抛投', 'main', 'power', {
    minLevel: 'intermediate', highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle', 'shoulder'],
    lowImpactAltName: '坐姿核心控制与轻弹力带推举', defaultSets: 3, workSecPerSet: 35, restSecBetweenSets: 75,
    repGuide: '3 组 × 6–8 次', effortRange: '7 / 10', cue: '起跳干脆、落地轻柔无声，控制膝踝稳定',
  }),
  make('bball_m_6', 'basketball', '抗对抗单侧负重行走', 'main', 'strength', {
    equipment: ['哑铃'], unilateral: true, defaultSets: 3, workSecPerSet: 35, restSecBetweenSets: 45,
    repGuide: '3 组 × 每侧 35 秒', effortRange: '5–6 / 10', cue: '模拟对抗中的躯干稳定，不向一侧歪斜',
  }),
  make('bball_cd_1', 'basketball', '小腿、大腿与内收肌拉伸', 'cooldown', 'recovery', {
    defaultSets: 2, workSecPerSet: 90, restSecBetweenSets: 15, repGuide: '每部位 2 组 × 30 秒', effortRange: '1–2 / 10',
    cue: '充分放松跳落与滑步紧绷肌群',
  }),
  make('bball_cd_2', 'basketball', '脚踝放松与呼吸整理', 'cooldown', 'recovery', {
    defaultSets: 1, workSecPerSet: 150, restSecBetweenSets: 0, repGuide: '2.5 分钟整理', effortRange: '1 / 10',
    cue: '慢走并活动脚踝，检查有无酸痛红肿',
  }),

  // ==================== 6. 足球 (Football) ====================
  make('ftb_wu_1', 'football', '足球动态热身（开合髋+前后摆腿）', 'warmup', 'mobility', {
    defaultSets: 2, workSecPerSet: 90, restSecBetweenSets: 15, repGuide: '2 轮动态热身', effortRange: '2–3 / 10',
    cue: '重点活动腹股沟、髋关节与脚踝',
  }),
  make('ftb_wu_2', 'football', '慢跑与变向步法激活', 'warmup', 'mobility', {
    defaultSets: 2, workSecPerSet: 60, restSecBetweenSets: 20, repGuide: '2 组激活', effortRange: '3–4 / 10',
    cue: '小步频切入，逐步进入启动状态',
  }),
  make('ftb_m_1', 'football', '敏捷梯 / 标志桶多向步法', 'main', 'skill', {
    highImpactLower: true, contraindicatedInjuries: ['ankle', 'knee'],
    lowImpactAltName: '慢速脚步协调控制练习', defaultSets: 4, workSecPerSet: 35, restSecBetweenSets: 50,
    repGuide: '4 组 × 35 秒', effortRange: '5–6 / 10', cue: '前脚掌轻快触地，重心微前倾',
  }),
  make('ftb_m_2', 'football', '20m 折返冲刺（1:2 间歇）', 'main', 'conditioning', {
    highImpactLower: true, contraindicatedInjuries: ['hamstring', 'knee', 'ankle'],
    lowImpactAltName: '中速有氧折返慢跑', defaultSets: 5, workSecPerSet: 25, restSecBetweenSets: 60,
    repGuide: '5 组 × 25 秒快跑 / 60 秒慢走', effortRange: '7–8 / 10', cue: '转身前先降重心减速，不直腿急刹',
  }),
  make('ftb_m_3', 'football', '北欧挺（腘绳肌防伤离心）', 'main', 'strength', {
    minLevel: 'intermediate', contraindicatedInjuries: ['hamstring', 'knee'],
    lowImpactAltName: '仰卧双腿滑盘/毛巾勾腿', defaultSets: 3, workSecPerSet: 35, restSecBetweenSets: 90,
    repGuide: '3 组 × 5–6 次慢下放', effortRange: '6–7 / 10', cue: '躯干与大腿呈直线，尽量匀速缓慢前倾',
  }),
  make('ftb_m_4', 'football', '单腿支撑平衡与摆腿控制', 'main', 'skill', {
    unilateral: true, defaultSets: 3, workSecPerSet: 35, restSecBetweenSets: 40,
    repGuide: '3 组 × 每侧 10 次', effortRange: '5 / 10', cue: '支撑腿微屈稳住，模拟射门支撑稳定性',
  }),
  make('ftb_m_5', 'football', '内收肌侧桥支撑（防腹股沟拉伤）', 'main', 'strength', {
    unilateral: true, defaultSets: 3, workSecPerSet: 25, restSecBetweenSets: 45,
    repGuide: '3 组 × 每侧 25 秒', effortRange: '5–6 / 10', cue: '新手可屈膝降低难度，骨盆不塌陷',
  }),
  make('ftb_m_6', 'football', '带球绕桩与短传控球节奏', 'main', 'skill', {
    equipment: ['足球'], defaultSets: 4, workSecPerSet: 90, restSecBetweenSets: 45,
    repGuide: '4 组 × 90 秒', effortRange: '5–6 / 10', cue: '左右脚交替触球，抬头观察周围空间',
  }),
  make('ftb_cd_1', 'football', '大腿后侧、内收肌与髋屈肌拉伸', 'cooldown', 'recovery', {
    defaultSets: 2, workSecPerSet: 90, restSecBetweenSets: 15, repGuide: '每部位 2 组 × 30 秒', effortRange: '1–2 / 10',
    cue: '轻柔拉伸大腿后侧与腹股沟，切忌硬压',
  }),
  make('ftb_cd_2', 'football', '慢走降心率放松', 'cooldown', 'recovery', {
    defaultSets: 1, workSecPerSet: 150, restSecBetweenSets: 0, repGuide: '2.5 分钟慢走', effortRange: '1 / 10',
    cue: '配合深呼吸平复心率',
  }),

  // ==================== 7. 骑行 (Cycling) ====================
  make('cyc_wu_1', 'cycling', '髋踝活动 + 轻齿比轻松踩踏', 'warmup', 'mobility', {
    equipment: ['自行车/动感单车'], defaultSets: 1, workSecPerSet: 360, restSecBetweenSets: 0,
    repGuide: '6 分钟轻齿比热身', effortRange: '2–3 / 10', cue: '踏频保持 85–90 rpm，膝盖上下轨迹顺直',
  }),
  make('cyc_wu_2', 'cycling', '高踏频神经唤醒', 'warmup', 'skill', {
    equipment: ['自行车/动感单车'], defaultSets: 2, workSecPerSet: 30, restSecBetweenSets: 45,
    repGuide: '2 组 × 30 秒轻快踩踏', effortRange: '4 / 10', cue: '踏频拉至 95–100 rpm 且臀部不弹跳',
  }),
  make('cyc_m_1', 'cycling', '轻松有氧稳态耐力骑行', 'main', 'conditioning', {
    equipment: ['自行车/动感单车'], defaultSets: 1, workSecPerSet: 1680, restSecBetweenSets: 0,
    repGuide: '连续 28 分钟稳态骑行', effortRange: '4–5 / 10', cue: '呼吸平稳可顺畅说话，保持均匀踏频',
  }),
  make('cyc_m_2', 'cycling', '稳态节奏 / 阈值间歇骑行', 'main', 'conditioning', {
    equipment: ['自行车/动感单车'], minLevel: 'intermediate', defaultSets: 3, workSecPerSet: 360, restSecBetweenSets: 150,
    repGuide: '3 组 × 6 分钟稳态发力 + 2.5 分钟轻松踩', effortRange: '7 / 10', cue: '发力均匀不猛冲，肩膀与握把保持放松',
  }),
  make('cyc_m_3', 'cycling', '模拟爬坡低踏频力量骑行', 'main', 'strength', {
    equipment: ['自行车/动感单车'], contraindicatedInjuries: ['knee'],
    lowImpactAltName: '中齿比 85 rpm 平路节奏骑行', defaultSets: 4, workSecPerSet: 180, restSecBetweenSets: 120,
    repGuide: '4 组 × 3 分钟中高阻力（踏频 65–75）', effortRange: '6–7 / 10', cue: '坐姿核心收紧，膝盖有不适立刻降阻力提踏频',
  }),
  make('cyc_m_4', 'cycling', '短间歇提速冲刺骑行', 'main', 'power', {
    equipment: ['自行车/动感单车'], minLevel: 'intermediate', defaultSets: 5, workSecPerSet: 45, restSecBetweenSets: 90,
    repGuide: '5 组 × 45 秒快骑 / 90 秒轻松踩', effortRange: '7–8 / 10', cue: '保持上半身稳定，不大幅左右晃车',
  }),
  make('cyc_m_5', 'cycling', '辅助臀推 / 臀桥（防骑行腰酸）', 'main', 'strength', {
    defaultSets: 3, workSecPerSet: 40, restSecBetweenSets: 60, repGuide: '3 组 × 12 次', effortRange: '5–6 / 10',
    cue: '顶端夹紧臀部停顿 1 秒，不过度顶腰',
  }),
  make('cyc_m_6', 'cycling', '平板支撑抗疲劳核心', 'main', 'strength', {
    defaultSets: 3, workSecPerSet: 45, restSecBetweenSets: 45, repGuide: '3 组 × 45 秒', effortRange: '5–6 / 10',
    cue: '头背臀一条直线，减少长骑后下背酸痛',
  }),
  make('cyc_cd_1', 'cycling', '轻齿比放松踩踏', 'cooldown', 'recovery', {
    equipment: ['自行车/动感单车'], defaultSets: 1, workSecPerSet: 240, restSecBetweenSets: 0,
    repGuide: '4 分钟轻松踩踏', effortRange: '1–2 / 10', cue: '极低阻力排酸放松',
  }),
  make('cyc_cd_2', 'cycling', '髋屈肌、腰背与股四头肌拉伸', 'cooldown', 'recovery', {
    defaultSets: 2, workSecPerSet: 75, restSecBetweenSets: 15, repGuide: '每部位 2 组 × 30 秒', effortRange: '1–2 / 10',
    cue: '骑行后重点打开髋前侧与胸椎',
  }),

  // ==================== 8. 网球 (Tennis) ====================
  make('ten_wu_1', 'tennis', '肩袖弹力带外旋 + 手腕激活', 'warmup', 'mobility', {
    equipment: ['弹力带'], defaultSets: 2, workSecPerSet: 75, restSecBetweenSets: 15, repGuide: '2 组 × 12 次', effortRange: '2–3 / 10',
    cue: '发球挥拍前充分激活肩后束与前臂',
  }),
  make('ten_wu_2', 'tennis', '底线小碎步与分腿垫步热身', 'warmup', 'mobility', {
    defaultSets: 2, workSecPerSet: 60, restSecBetweenSets: 20, repGuide: '2 组 × 60 秒', effortRange: '3–4 / 10',
    cue: '落地轻巧，模拟接发球准备姿态',
  }),
  make('ten_m_1', 'tennis', '分腿垫步 + 底线多向移动挥拍', 'main', 'skill', {
    equipment: ['网球拍'], defaultSets: 4, workSecPerSet: 60, restSecBetweenSets: 45,
    repGuide: '4 组 × 60 秒模拟回合', effortRange: '5–6 / 10', cue: '先小碎步到位再转髋挥拍，打完及时回中',
  }),
  make('ten_m_2', 'tennis', '45° 侧向急停制动与回位', 'main', 'power', {
    unilateral: true, highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle'],
    lowImpactAltName: '原地左右重心平稳转移', defaultSets: 3, workSecPerSet: 30, restSecBetweenSets: 60,
    repGuide: '3 组 × 每侧 6 次制动', effortRange: '6–7 / 10', cue: '外侧脚稳稳刹停，屈髋不耸肩',
  }),
  make('ten_m_3', 'tennis', '药球 / 弹力带转体爆发练习', 'main', 'power', {
    equipment: ['药球/弹力带'], unilateral: true, contraindicatedInjuries: ['lower_back', 'shoulder'],
    lowImpactAltName: '轻阻力坐姿躯干控制转体', defaultSets: 3, workSecPerSet: 30, restSecBetweenSets: 60,
    repGuide: '3 组 × 每侧 8–10 次', effortRange: '6–7 / 10', cue: '蹬地转髋带动核心与手臂，体会动力链传导',
  }),
  make('ten_m_4', 'tennis', '20s:40s 多回合步法间歇', 'main', 'conditioning', {
    highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle'],
    lowImpactAltName: '原地高步频轻量步法间歇', defaultSets: 5, workSecPerSet: 20, restSecBetweenSets: 40,
    repGuide: '5 组 × 20 秒快步法 / 40 秒慢走', effortRange: '7–8 / 10', cue: '贴近真实网球回合节奏，组间调整呼吸',
  }),
  make('ten_m_5', 'tennis', '肩后束 YTW 稳定强化', 'main', 'strength', {
    contraindicatedInjuries: ['shoulder'], lowImpactAltName: '靠墙天使轻幅肩胛活动',
    defaultSets: 3, workSecPerSet: 45, restSecBetweenSets: 45, repGuide: '3 组 × 各 8 次', effortRange: '4–5 / 10',
    cue: '极轻重量或徒手，保护发球肩袖',
  }),
  make('ten_m_6', 'tennis', '单腿侧向落地定格', 'main', 'strength', {
    unilateral: true, highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle'],
    lowImpactAltName: '双腿稳态平衡站立', defaultSets: 3, workSecPerSet: 30, restSecBetweenSets: 45,
    repGuide: '3 组 × 每侧 6 次定格 2 秒', effortRange: '5–6 / 10', cue: '落地后迅速稳住膝踝，避免侧晃',
  }),
  make('ten_cd_1', 'tennis', '前臂、肩后侧与背阔肌拉伸', 'cooldown', 'recovery', {
    defaultSets: 2, workSecPerSet: 75, restSecBetweenSets: 15, repGuide: '每侧 2 组 × 30 秒', effortRange: '1–2 / 10',
    cue: '重点放松握拍侧前臂屈伸肌群，预防网球肘',
  }),
  make('ten_cd_2', 'tennis', '下肢拉伸与深呼吸整理', 'cooldown', 'recovery', {
    defaultSets: 1, workSecPerSet: 180, restSecBetweenSets: 0, repGuide: '3 分钟下肢放松', effortRange: '1 / 10',
    cue: '舒展小腿、臀部与大腿内侧',
  }),

  // ==================== 9. 羽毛球 (Badminton) ====================
  make('bad_wu_1', 'badminton', '手腕、肩袖与脚踝动态热身', 'warmup', 'mobility', {
    defaultSets: 2, workSecPerSet: 75, restSecBetweenSets: 15, repGuide: '2 轮关节热身', effortRange: '2–3 / 10',
    cue: '充分绕环手腕脚踝，减少启动扭伤',
  }),
  make('bad_wu_2', 'badminton', '轻快并步与起动步激活', 'warmup', 'mobility', {
    defaultSets: 2, workSecPerSet: 60, restSecBetweenSets: 20, repGuide: '2 组 × 60 秒', effortRange: '3–4 / 10',
    cue: '微屈膝降重心，保持脚掌弹性',
  }),
  make('bad_m_1', 'badminton', '六点米字步法练习', 'main', 'skill', {
    highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle'],
    lowImpactAltName: '慢速四点脚步路线练习', defaultSets: 4, workSecPerSet: 45, restSecBetweenSets: 60,
    repGuide: '4 组 × 45 秒', effortRange: '6–7 / 10', cue: '每到位回中做小垫步，重心平稳不起伏',
  }),
  make('bad_m_2', 'badminton', '网前弓步接球制动回位', 'main', 'strength', {
    unilateral: true, highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle'],
    lowImpactAltName: '原地控制性后撤弓步蹲', defaultSets: 3, workSecPerSet: 35, restSecBetweenSets: 60,
    repGuide: '3 组 × 每侧 8 次', effortRange: '6–7 / 10', cue: '脚跟先轻着地过渡全脚掌，膝盖不对内扣',
  }),
  make('bad_m_3', 'badminton', '20s:40s 高频多球步法间歇', 'main', 'conditioning', {
    highImpactLower: true, contraindicatedInjuries: ['knee', 'ankle'],
    lowImpactAltName: '原地高频挥拍与核心间歇', defaultSets: 5, workSecPerSet: 20, restSecBetweenSets: 40,
    repGuide: '5 组 × 20 秒快节奏 / 40 秒慢走', effortRange: '7–8 / 10', cue: '贴近快节奏多拍回合，保持动作轻快',
  }),
  make('bad_m_4', 'badminton', '低幅踝跳弹性练习', 'main', 'power', {
    minLevel: 'intermediate', highImpactLower: true, contraindicatedInjuries: ['ankle', 'knee'],
    lowImpactAltName: '慢速双腿提踵强化跟腱', defaultSets: 3, workSecPerSet: 25, restSecBetweenSets: 60,
    repGuide: '3 组 × 12–15 次', effortRange: '6 / 10', cue: '前脚掌短触地、快速弹起，幅度不必过高',
  }),
  make('bad_m_5', 'badminton', '挥拍空拍发力与核心转体', 'main', 'skill', {
    equipment: ['羽毛球拍'], contraindicatedInjuries: ['shoulder', 'wrist_elbow'],
    lowImpactAltName: '下肢轻快垫步与无负荷核心转体', defaultSets: 4, workSecPerSet: 45, restSecBetweenSets: 45,
    repGuide: '4 组 × 15 次规范挥拍', effortRange: '5 / 10', cue: '引拍放松，击球瞬间手腕小臂协同加速',
  }),
  make('bad_m_6', 'badminton', '单腿稳定平衡与核心抗旋', 'main', 'strength', {
    unilateral: true, defaultSets: 3, workSecPerSet: 35, restSecBetweenSets: 40,
    repGuide: '3 组 × 每侧 35 秒', effortRange: '5 / 10', cue: '提升后场蹬转后的落地稳定性',
  }),
  make('bad_cd_1', 'badminton', '小腿、跟腱与大腿前后侧拉伸', 'cooldown', 'recovery', {
    defaultSets: 2, workSecPerSet: 80, restSecBetweenSets: 15, repGuide: '每部位 2 组 × 30 秒', effortRange: '1–2 / 10',
    cue: '充分放松弓步腿与起跳小腿',
  }),
  make('bad_cd_2', 'badminton', '肩袖、前臂拉伸与深呼吸', 'cooldown', 'recovery', {
    defaultSets: 1, workSecPerSet: 150, restSecBetweenSets: 0, repGuide: '2.5 分钟整理', effortRange: '1 / 10',
    cue: '放松持拍侧肩背与前臂',
  }),

  // ==================== 10. 徒步 (Hiking) ====================
  make('hik_wu_1', 'hiking', '髋膝踝绕环与动态弓步', 'warmup', 'mobility', {
    defaultSets: 2, workSecPerSet: 90, restSecBetweenSets: 15, repGuide: '2 轮动态激活', effortRange: '2–3 / 10',
    cue: '活动脚踝背屈与髋部，为爬升下坡做好准备',
  }),
  make('hik_wu_2', 'hiking', '轻快步行升温', 'warmup', 'conditioning', {
    defaultSets: 1, workSecPerSet: 240, restSecBetweenSets: 0, repGuide: '4 分钟轻松快走', effortRange: '2–3 / 10',
    cue: '步幅自然，摆臂轻松',
  }),
  make('hik_m_1', 'hiking', '斜坡快走 / 爬楼有氧耐力', 'main', 'conditioning', {
    contraindicatedInjuries: ['knee'], lowImpactAltName: '平路中等配速健走',
    defaultSets: 1, workSecPerSet: 1500, restSecBetweenSets: 0, repGuide: '连续 25 分钟爬坡/爬楼稳态走',
    effortRange: '5–6 / 10', cue: '保持均匀呼吸与步频，全脚掌发力上蹬',
  }),
  make('hik_m_2', 'hiking', '控速下台阶离心护膝练习', 'main', 'strength', {
    unilateral: true, contraindicatedInjuries: ['knee'], lowImpactAltName: '无痛角度靠墙静蹲',
    defaultSets: 3, workSecPerSet: 45, restSecBetweenSets: 60, repGuide: '3 组 × 每侧 10 次（3 秒慢下）',
    effortRange: '5–6 / 10', cue: '模拟徒步下坡缓冲，下放慢且稳、膝不对内扣',
  }),
  make('hik_m_3', 'hiking', '轻背包登阶耐力练习', 'main', 'strength', {
    equipment: ['背包/台阶'], unilateral: true, contraindicatedInjuries: ['knee', 'lower_back'],
    lowImpactAltName: '徒手低台阶交替上下', defaultSets: 3, workSecPerSet: 50, restSecBetweenSets: 60,
    repGuide: '3 组 × 每侧 12 次', effortRange: '6 / 10', cue: '臀部主动发力蹬起，上身不要过度前趴',
  }),
  make('hik_m_4', 'hiking', '单腿平衡防崴脚训练', 'main', 'skill', {
    unilateral: true, defaultSets: 3, workSecPerSet: 40, restSecBetweenSets: 30,
    repGuide: '3 组 × 每侧 40 秒', effortRange: '4 / 10', cue: '单脚稳站，进阶可缓慢转头增加难度',
  }),
  make('hik_m_5', 'hiking', '臀腿耐力后撤箭步蹲', 'main', 'strength', {
    unilateral: true, contraindicatedInjuries: ['knee', 'ankle'], lowImpactAltName: '仰卧臀桥耐力组',
    defaultSets: 3, workSecPerSet: 40, restSecBetweenSets: 60, repGuide: '3 组 × 每侧 10–12 次',
    effortRange: '6 / 10', cue: '后撤步更护膝，起身用前腿臀部发力',
  }),
  make('hik_m_6', 'hiking', '负重核心抗屈曲支撑', 'main', 'strength', {
    defaultSets: 3, workSecPerSet: 45, restSecBetweenSets: 45, repGuide: '3 组 × 45 秒',
    effortRange: '5 / 10', cue: '强化长距离背包时的腰背耐受度',
  }),
  make('hik_cd_1', 'hiking', '小腿、臀肌与大腿前侧拉伸', 'cooldown', 'recovery', {
    defaultSets: 2, workSecPerSet: 90, restSecBetweenSets: 15, repGuide: '每部位 2 组 × 30 秒',
    effortRange: '1–2 / 10', cue: '爬坡下坡后充分舒展臀腿与小腿',
  }),
  make('hik_cd_2', 'hiking', '足底与脚踝放松整理', 'cooldown', 'recovery', {
    defaultSets: 1, workSecPerSet: 150, restSecBetweenSets: 0, repGuide: '2.5 分钟放松',
    effortRange: '1 / 10', cue: '轻滚足底并缓慢呼吸放松',
  }),
];

export function getExercisesBySport(sportId: CoreSportId): ExerciseItem[] {
  return EXERCISE_LIBRARY.filter((e) => e.sportId === sportId);
}
