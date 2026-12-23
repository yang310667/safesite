import type {
  ChecklistTemplateItem,
  ContractorStatus,
  ContractorTier,
  DefectStatus,
  DefectType,
  PermitStatus,
  PermitWorkType,
  QualificationRule,
  RiskLevel,
  Role,
  User,
  WorkerEntryStatus,
} from '@/types';

export const DEMO_USERS: Record<Role, User> = {
  ADMIN: {
    id: 'USR-ADMIN',
    username: 'sys.admin',
    displayName: '陳志豪',
    title: '系統管理員 / 工地主任',
    role: 'ADMIN',
    email: 'admin@safesite.demo',
    phone: '0910-001-100',
    department: '專案工務暨系統管理部',
  },
  EHS_OFFICER: {
    id: 'USR-EHS',
    username: 'ehs.lin',
    displayName: '林雅婷',
    title: '資深職安衛管理師 (EHS)',
    role: 'EHS_OFFICER',
    email: 'ehs.lin@safesite.demo',
    phone: '0910-002-200',
    department: '工地安全衛生管理室',
  },
  CONTRACTOR: {
    id: 'USR-CTR-01',
    username: 'ctr.wang',
    displayName: '王建國',
    title: '承攬商現場負責人',
    role: 'CONTRACTOR',
    email: 'wang@hongtai-mep.demo',
    phone: '0921-334-510',
    contractorId: 'CTR-001',
    department: '宏泰機電工程有限公司',
  },
  MANAGER: {
    id: 'USR-MGR',
    username: 'mgr.chang',
    displayName: '張明德',
    title: '業主專案總監 (唯讀)',
    role: 'MANAGER',
    email: 'director@fabx1.demo',
    phone: '0910-009-900',
    department: '業主建廠專案處',
  },
};

export const ROLE_LABELS: Record<Role, { label: string; shortLabel: string; color: string; description: string }> = {
  ADMIN: {
    label: '系統管理員 (Admin)',
    shortLabel: 'Admin',
    color: 'indigo-9',
    description: '完整系統管理、規則設定與稽核權限',
  },
  EHS_OFFICER: {
    label: '工安管理人員 (EHS Officer)',
    shortLabel: 'EHS',
    color: 'teal-8',
    description: '審核作業許可、執行巡檢、指派與複查缺失',
  },
  CONTRACTOR: {
    label: '承攬商 (Contractor)',
    shortLabel: '承攬商',
    color: 'amber-9',
    description: '僅檢視與操作自身公司人員、申請 PTW 與提交缺失改善',
  },
  MANAGER: {
    label: '業主／管理階層 (Manager)',
    shortLabel: '管理階層',
    color: 'blue-grey-8',
    description: 'Dashboard 總覽與統計報表（唯讀模式）',
  },
};

export const PERMIT_WORK_TYPE_META: Record<
  PermitWorkType,
  { label: string; en: string; icon: string; color: string }
> = {
  HOT_WORK: { label: '動火作業', en: 'Hot Work', icon: 'local_fire_department', color: 'deep-orange-8' },
  WORK_AT_HEIGHT: { label: '高處作業', en: 'Work at Height', icon: 'height', color: 'amber-9' },
  LIFTING: { label: '吊掛作業', en: 'Lifting', icon: 'precision_manufacturing', color: 'blue-8' },
  CONFINED_SPACE: { label: '局限空間作業', en: 'Confined Space', icon: 'sensor_door', color: 'purple-8' },
  EXCAVATION: { label: '開挖作業', en: 'Excavation', icon: 'landscape', color: 'brown-7' },
  ELECTRICAL: { label: '電氣作業', en: 'Electrical / LOTO', icon: 'bolt', color: 'red-8' },
};

export const PERMIT_STATUS_META: Record<
  PermitStatus,
  { label: string; color: string; textColor: string; bgHex: string; textHex: string }
> = {
  DRAFT: { label: '草稿', color: 'grey-6', textColor: 'white', bgHex: '#F1F5F9', textHex: '#475569' },
  PENDING_APPROVAL: { label: '待審核', color: 'amber-8', textColor: 'white', bgHex: '#FEF3C7', textHex: '#B45309' },
  RETURNED: { label: '退回補件', color: 'orange-8', textColor: 'white', bgHex: '#FFEDD5', textHex: '#C2410C' },
  REJECTED: { label: '已駁回', color: 'red-8', textColor: 'white', bgHex: '#FEE2E2', textHex: '#B91C1C' },
  APPROVED: { label: '已核准', color: 'teal-7', textColor: 'white', bgHex: '#CCFBF1', textHex: '#0F766E' },
  IN_PROGRESS: { label: '施工中', color: 'blue-8', textColor: 'white', bgHex: '#DBEAFE', textHex: '#1D4ED8' },
  SUSPENDED: { label: '暫停作業', color: 'deep-orange-9', textColor: 'white', bgHex: '#FEE2E2', textHex: '#9A3412' },
  PENDING_COMPLETION: { label: '待完工確認', color: 'indigo-7', textColor: 'white', bgHex: '#E0E7FF', textHex: '#4338CA' },
  CLOSED: { label: '已結案', color: 'green-8', textColor: 'white', bgHex: '#DCFCE7', textHex: '#15803D' },
  CANCELLED: { label: '已取消', color: 'grey-7', textColor: 'white', bgHex: '#E2E8F0', textHex: '#475569' },
  OVERDUE: { label: '許可逾期', color: 'negative', textColor: 'white', bgHex: '#FEE2E2', textHex: '#DC2626' },
};

export const DEFECT_STATUS_META: Record<
  DefectStatus,
  { label: string; bgHex: string; textHex: string }
> = {
  REPORTED: { label: '新通報', bgHex: '#F1F5F9', textHex: '#334155' },
  ASSIGNED: { label: '已指派', bgHex: '#FEF3C7', textHex: '#B45309' },
  IN_PROGRESS: { label: '改善中', bgHex: '#DBEAFE', textHex: '#1D4ED8' },
  PENDING_REVIEW: { label: '待複查', bgHex: '#E0E7FF', textHex: '#4338CA' },
  CLOSED: { label: '已結案', bgHex: '#DCFCE7', textHex: '#15803D' },
};

export const DEFECT_TYPE_LABELS: Record<DefectType, string> = {
  FALL_PROTECTION: '墜落防護',
  ELECTRICAL_HAZARD: '感電危害',
  LIFTING_OPERATION: '吊掛作業',
  HOT_WORK: '動火作業',
  PPE: '個人防護具',
  SCAFFOLDING: '施工架',
  EQUIPMENT: '機具設備',
  CHEMICAL: '化學品管理',
  CONFINED_SPACE: '局限空間',
  HOUSEKEEPING: '環境與整理整頓',
};

export const RISK_LEVEL_META: Record<RiskLevel, { label: string; bgHex: string; textHex: string; hex: string }> = {
  LOW: { label: '低風險', bgHex: '#DCFCE7', textHex: '#15803D', hex: '#15803D' },
  MEDIUM: { label: '中風險', bgHex: '#FEF3C7', textHex: '#B45309', hex: '#D97706' },
  HIGH: { label: '高風險', bgHex: '#FFEDD5', textHex: '#C2410C', hex: '#EA580C' },
  CRITICAL: { label: '極高風險', bgHex: '#FEE2E2', textHex: '#B91C1C', hex: '#DC2626' },
};

export const WORKER_ENTRY_STATUS_META: Record<
  WorkerEntryStatus,
  { label: string; bgHex: string; textHex: string }
> = {
  QUALIFIED: { label: '符合資格', bgHex: '#DCFCE7', textHex: '#15803D' },
  PENDING_DOCS: { label: '待補文件', bgHex: '#FEF3C7', textHex: '#B45309' },
  PENDING_REVIEW: { label: '待確認', bgHex: '#DBEAFE', textHex: '#1D4ED8' },
  EXPIRED: { label: '資格失效', bgHex: '#FEE2E2', textHex: '#B91C1C' },
  SUSPENDED: { label: '暫停進場', bgHex: '#F1F5F9', textHex: '#991B1B' },
};

export const CONTRACTOR_TIER_LABELS: Record<ContractorTier, string> = {
  PRIMARY: '主承攬商 (Tier 1)',
  SUB_TIER_1: '一級再承攬商 (Tier 2)',
  SUB_TIER_2: '二級再承攬商 (Tier 3)',
};

export const CONTRACTOR_STATUS_META: Record<
  ContractorStatus,
  { label: string; bgHex: string; textHex: string }
> = {
  ACTIVE: { label: '正常進場', bgHex: '#DCFCE7', textHex: '#15803D' },
  WARNING: { label: '加強督導', bgHex: '#FEF3C7', textHex: '#B45309' },
  SUSPENDED: { label: '停工改善', bgHex: '#FEE2E2', textHex: '#B91C1C' },
  COMPLETED: { label: '已完工退場', bgHex: '#F1F5F9', textHex: '#475569' },
};

export const DEFAULT_QUALIFICATION_RULES: QualificationRule[] = [
  {
    id: 'RULE-TRN-GENERAL',
    code: 'TRN-GEN-01',
    name: '一般安全衛生入場教育訓練',
    category: 'TRAINING',
    requiresExpiry: true,
    defaultValidDays: 365,
    expiringAlertDays: 30,
    requiredForPermitTypes: [],
    description: '進場施工基本職安衛教育（示範可設定規則，實際效期依專案管理規定）',
    isDemoConfigurable: true,
  },
  {
    id: 'RULE-CERT-HOTWORK',
    code: 'CERT-HW-01',
    name: '電焊／氣焊動火作業資格證照',
    category: 'CERTIFICATE',
    requiresExpiry: true,
    defaultValidDays: 1095,
    expiringAlertDays: 30,
    requiredForPermitTypes: ['HOT_WORK'],
    description: '執行切割、焊接等動火作業之操作人員資格（示範設定）',
    isDemoConfigurable: true,
  },
  {
    id: 'RULE-CERT-HEIGHT',
    code: 'CERT-WH-01',
    name: '高處防墜與屋頂作業安全訓練',
    category: 'TRAINING',
    requiresExpiry: true,
    defaultValidDays: 730,
    expiringAlertDays: 30,
    requiredForPermitTypes: ['WORK_AT_HEIGHT'],
    description: '2 公尺以上高處作業、施工架或高空作業車人員訓練（示範設定）',
    isDemoConfigurable: true,
  },
  {
    id: 'RULE-CERT-LIFTING',
    code: 'CERT-LF-01',
    name: '起重吊掛作業操作／指揮人員證照',
    category: 'CERTIFICATE',
    requiresExpiry: true,
    defaultValidDays: 1095,
    expiringAlertDays: 45,
    requiredForPermitTypes: ['LIFTING'],
    description: '固定式／移動式起重機操作或吊掛作業資格（示範設定）',
    isDemoConfigurable: true,
  },
  {
    id: 'RULE-CERT-CONFINED',
    code: 'CERT-CS-01',
    name: '缺氧／局限空間作業主管及人員訓練',
    category: 'CERTIFICATE',
    requiresExpiry: true,
    defaultValidDays: 1095,
    expiringAlertDays: 30,
    requiredForPermitTypes: ['CONFINED_SPACE'],
    description: '進入儲槽、管溝、人孔等局限空間必要資格（示範設定）',
    isDemoConfigurable: true,
  },
  {
    id: 'RULE-CERT-EXCAVATION',
    code: 'CERT-EX-01',
    name: '露天開挖作業主管／現場安全訓練',
    category: 'TRAINING',
    requiresExpiry: false,
    defaultValidDays: null,
    expiringAlertDays: 30,
    requiredForPermitTypes: ['EXCAVATION'],
    description: '開挖支撐與管線保護實務訓練（示範：無固定到期日，依專案回訓規範）',
    isDemoConfigurable: true,
  },
  {
    id: 'RULE-CERT-ELEC',
    code: 'CERT-EL-01',
    name: '高低壓電氣技術人員／LOTO 上鎖掛牌資格',
    category: 'CERTIFICATE',
    requiresExpiry: false,
    defaultValidDays: null,
    expiringAlertDays: 30,
    requiredForPermitTypes: ['ELECTRICAL'],
    description: '室內配線／甲乙級電匠與能源隔離訓練（示範：證照無固定法定到期日）',
    isDemoConfigurable: true,
  },
];

export const DEFAULT_CHECKLIST_TEMPLATES: ChecklistTemplateItem[] = [
  // HOT_WORK
  { id: 'TPL-HW-1', workType: 'HOT_WORK', itemCode: 'HW-01', label: '作業半徑內可燃物已清除或以防火毯確實隔離', mandatory: true },
  { id: 'TPL-HW-2', workType: 'HOT_WORK', itemCode: 'HW-02', label: '現場配置有效滅火器（壓力正常、未過期）及消防水源', mandatory: true },
  { id: 'TPL-HW-3', workType: 'HOT_WORK', itemCode: 'HW-03', label: '已指派專責監火人員（Fire Watch）於現場全程監護', mandatory: true },
  { id: 'TPL-HW-4', workType: 'HOT_WORK', itemCode: 'HW-04', label: '必要之可燃性氣體偵測完成且數值於安全範圍', mandatory: true },
  { id: 'TPL-HW-5', workType: 'HOT_WORK', itemCode: 'HW-05', label: '已規劃動火完成後 30~60 分鐘餘燼巡查安排', mandatory: true },

  // WORK_AT_HEIGHT
  { id: 'TPL-WH-1', workType: 'WORK_AT_HEIGHT', itemCode: 'WH-01', label: '工作平台、護欄或防墜網等集體防墜設施已確認穩固', mandatory: true },
  { id: 'TPL-WH-2', workType: 'WORK_AT_HEIGHT', itemCode: 'WH-02', label: '背負式安全帶、雙掛鉤及適當獨立繫掛點檢查合格', mandatory: true },
  { id: 'TPL-WH-3', workType: 'WORK_AT_HEIGHT', itemCode: 'WH-03', label: '樓板開口、管井與臨邊已設置護欄或覆蓋固定並警示', mandatory: true },
  { id: 'TPL-WH-4', workType: 'WORK_AT_HEIGHT', itemCode: 'WH-04', label: '風速、雨勢及照明等作業環境條件確認安全', mandatory: true },
  { id: 'TPL-WH-5', workType: 'WORK_AT_HEIGHT', itemCode: 'WH-05', label: '墜落後緊急救援計畫與通訊方式已確認', mandatory: true },

  // LIFTING
  { id: 'TPL-LF-1', workType: 'LIFTING', itemCode: 'LF-01', label: '起重機操作人員與吊掛指揮人員資格查驗無誤', mandatory: true },
  { id: 'TPL-LF-2', workType: 'LIFTING', itemCode: 'LF-02', label: '鋼索、吊帶、卸克、過捲預防裝置及防滑舌片檢查合格', mandatory: true },
  { id: 'TPL-LF-3', workType: 'LIFTING', itemCode: 'LF-03', label: '吊掛作業計畫書、荷重計算及地面承載力確認完成', mandatory: true },
  { id: 'TPL-LF-4', workType: 'LIFTING', itemCode: 'LF-04', label: '吊掛半徑下方危險區域已拉設圍籬隔離並禁入', mandatory: true },
  { id: 'TPL-LF-5', workType: 'LIFTING', itemCode: 'LF-05', label: '統一指揮手勢、哨音與無線電通訊頻道確認暢通', mandatory: true },

  // CONFINED_SPACE
  { id: 'TPL-CS-1', workType: 'CONFINED_SPACE', itemCode: 'CS-01', label: '已完成局限空間危害辨識及能源／管路隔離盲封', mandatory: true },
  { id: 'TPL-CS-2', workType: 'CONFINED_SPACE', itemCode: 'CS-02', label: '進入前四用氣體偵測（O2、LEL、H2S、CO）完成並記錄', mandatory: true },
  { id: 'TPL-CS-3', workType: 'CONFINED_SPACE', itemCode: 'CS-03', label: '強制機械通風換氣設備運轉正常並持續監測', mandatory: true },
  { id: 'TPL-CS-4', workType: 'CONFINED_SPACE', itemCode: 'CS-04', label: '出入口已派駐專責監視人員並落實人員進出登記', mandatory: true },
  { id: 'TPL-CS-5', workType: 'CONFINED_SPACE', itemCode: 'CS-05', label: '三腳架、救生索、呼吸防護具等救援設備就位待命', mandatory: true },

  // EXCAVATION
  { id: 'TPL-EX-1', workType: 'EXCAVATION', itemCode: 'EX-01', label: '已完成地下電力、瓦斯、給排水等既有管線套繪與試挖確認', mandatory: true },
  { id: 'TPL-EX-2', workType: 'EXCAVATION', itemCode: 'EX-02', label: '擋土支撐、邊坡放坡或防止崩塌措施已檢視無裂縫變位', mandatory: true },
  { id: 'TPL-EX-3', workType: 'EXCAVATION', itemCode: 'EX-03', label: '開挖周邊安全圍籬、警示燈及土方堆置安全距離確認', mandatory: true },
  { id: 'TPL-EX-4', workType: 'EXCAVATION', itemCode: 'EX-04', label: '人員安全上下階梯／爬梯與緊急撤離動線設置完善', mandatory: true },
  { id: 'TPL-EX-5', workType: 'EXCAVATION', itemCode: 'EX-05', label: '排水抽水與周邊鄰房／道路沉陷觀測確認正常', mandatory: true },

  // ELECTRICAL
  { id: 'TPL-EL-1', workType: 'ELECTRICAL', itemCode: 'EL-01', label: '已執行斷電、上鎖掛牌（LOTO）並張貼禁止送電標示', mandatory: true },
  { id: 'TPL-EL-2', workType: 'ELECTRICAL', itemCode: 'EL-02', label: '使用合格檢電筆執行檢電確認無殘留電壓，必要時裝設接地線', mandatory: true },
  { id: 'TPL-EL-3', workType: 'ELECTRICAL', itemCode: 'EL-03', label: '作業人員已穿戴絕緣手套、絕緣鞋及使用絕緣工具', mandatory: true },
  { id: 'TPL-EL-4', workType: 'ELECTRICAL', itemCode: 'EL-04', label: '活線鄰近區域已加裝絕緣防護遮蔽與隔離警示', mandatory: true },
];
