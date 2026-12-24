import type {
  AuditLog,
  ConstructionSite,
  Contractor,
  CoordinationMeeting,
  DefectStatus,
  DefectType,
  HazardNotification,
  PermitChecklist,
  PermitStatus,
  PermitWorkType,
  RiskLevel,
  SafeSiteDatabase,
  SafetyAlert,
  SafetyDefect,
  SafetyIncident,
  SafetyInspection,
  SensorDevice,
  SensorReading,
  ToolboxMeeting,
  TrainingRecord,
  Worker,
  WorkerCertificate,
  WorkerEntryStatus,
  WorkPermit,
  WorkZone,
} from '@/types';
import { DEFAULT_CHECKLIST_TEMPLATES, DEFAULT_QUALIFICATION_RULES } from '@/constants/safety';
import { buildDay2SeedCollections } from './day2SeedFactory';
import { offsetDateOnly, offsetDaysIso } from '@/utils/date';

export const SEED_SCHEMA_VERSION = 2;

function buildChecklistsForTypes(
  workTypes: PermitWorkType[],
  defaultResult: PermitChecklist['result'] = 'PASS'
): PermitChecklist[] {
  return DEFAULT_CHECKLIST_TEMPLATES.filter((t) => workTypes.includes(t.workType)).map((tpl, idx) => ({
    id: `CHK-${tpl.itemCode}-${idx + 1}`,
    workType: tpl.workType,
    itemCode: tpl.itemCode,
    label: tpl.label,
    mandatory: tpl.mandatory,
    result: defaultResult,
    remark: '',
  }));
}

export function createSeedDatabase(): SafeSiteDatabase {
  const siteId = 'SITE-FAB-X1';
  const createdBase = offsetDaysIso(-45, 8, 30);

  const sites: ConstructionSite[] = [
    {
      id: siteId,
      code: 'FAB-X1-2026',
      name: '新竹先進製程晶圓廠新建工程 (Fab-X1)',
      location: '新竹科學園區擴建基地北側 B2 區',
      clientName: '晶曜半導體股份有限公司（虛構示範業主）',
      projectManager: '陳志豪',
      ehsLead: '林雅婷',
      startDate: offsetDateOnly(-180),
      expectedEndDate: offsetDateOnly(365),
      status: 'ACTIVE',
      createdAt: createdBase,
      createdBy: '陳志豪',
      updatedAt: offsetDaysIso(-1, 17, 0),
      updatedBy: '陳志豪',
    },
  ];

  const zones: WorkZone[] = [
    {
      id: 'ZONE-A',
      siteId,
      code: 'Z-A',
      name: 'Zone-A 主廠房潔淨室棟',
      building: 'FAB 主棟',
      floorOrArea: '3F–4F 潔淨室暨夾層',
      riskProfile: 'HIGH',
      zoneSupervisor: '鄭明哲',
      status: 'ACTIVE',
      createdAt: createdBase,
      createdBy: '陳志豪',
      updatedAt: createdBase,
      updatedBy: '陳志豪',
    },
    {
      id: 'ZONE-B',
      siteId,
      code: 'Z-B',
      name: 'Zone-B 動力系統與廠務棟',
      building: 'CUB 廠務棟',
      floorOrArea: '1F–2F 冰水主機與變電站',
      riskProfile: 'CRITICAL',
      zoneSupervisor: '郭俊彥',
      status: 'ACTIVE',
      createdAt: createdBase,
      createdBy: '陳志豪',
      updatedAt: createdBase,
      updatedBy: '陳志豪',
    },
    {
      id: 'ZONE-C',
      siteId,
      code: 'Z-C',
      name: 'Zone-C 屋頂排氣與鋼構高空區',
      building: 'FAB 屋頂層',
      floorOrArea: 'RF 排氣風車與鋼構平台',
      riskProfile: 'CRITICAL',
      zoneSupervisor: '許文傑',
      status: 'ACTIVE',
      createdAt: createdBase,
      createdBy: '陳志豪',
      updatedAt: createdBase,
      updatedBy: '陳志豪',
    },
    {
      id: 'ZONE-D',
      siteId,
      code: 'Z-D',
      name: 'Zone-D 地下管溝與土木開挖區',
      building: '外圍土木區',
      floorOrArea: 'B1–B2 共同管溝與集水坑',
      riskProfile: 'HIGH',
      zoneSupervisor: '葉宗翰',
      status: 'ACTIVE',
      createdAt: createdBase,
      createdBy: '陳志豪',
      updatedAt: createdBase,
      updatedBy: '陳志豪',
    },
  ];

  const contractors: Contractor[] = [
    {
      id: 'CTR-001',
      siteId,
      code: 'C-2026-001',
      companyName: '宏泰機電工程有限公司',
      taxId: '24510891',
      tier: 'PRIMARY',
      parentContractorId: null,
      representative: '王建國',
      safetyContact: '劉佩珊',
      phone: '03-577-1021',
      email: 'ehs@hongtai-mep.demo',
      workScope: '全廠高低壓電力系統、潔淨室機電管路與排氣設備安裝',
      zoneIds: ['ZONE-A', 'ZONE-B', 'ZONE-C'],
      contractStartDate: offsetDateOnly(-150),
      contractEndDate: offsetDateOnly(300),
      hazardNotificationStatus: 'COMPLETED',
      status: 'ACTIVE',
      createdAt: createdBase,
      createdBy: '陳志豪',
      updatedAt: offsetDaysIso(-2, 10, 0),
      updatedBy: '林雅婷',
    },
    {
      id: 'CTR-002',
      siteId,
      code: 'C-2026-002',
      companyName: '巨鼎鋼構重工股份有限公司',
      taxId: '53890124',
      tier: 'PRIMARY',
      parentContractorId: null,
      representative: '謝志銘',
      safetyContact: '蔡佳蓉',
      phone: '03-577-2045',
      email: 'safety@juding-steel.demo',
      workScope: '屋頂鋼構桁架吊裝、高空作業平台與大型風車吊掛',
      zoneIds: ['ZONE-A', 'ZONE-C'],
      contractStartDate: offsetDateOnly(-160),
      contractEndDate: offsetDateOnly(240),
      hazardNotificationStatus: 'COMPLETED',
      status: 'WARNING',
      createdAt: createdBase,
      createdBy: '陳志豪',
      updatedAt: offsetDaysIso(-1, 14, 0),
      updatedBy: '林雅婷',
    },
    {
      id: 'CTR-003',
      siteId,
      code: 'C-2026-003',
      companyName: '永固基礎營造股份有限公司',
      taxId: '16284930',
      tier: 'PRIMARY',
      parentContractorId: null,
      representative: '林慶祥',
      safetyContact: '黃宇軒',
      phone: '03-577-3088',
      email: 'ehs@yonggu-civil.demo',
      workScope: '地下共同管溝開挖、擋土支撐、集水井及結構灌漿',
      zoneIds: ['ZONE-D', 'ZONE-B'],
      contractStartDate: offsetDateOnly(-175),
      contractEndDate: offsetDateOnly(180),
      hazardNotificationStatus: 'COMPLETED',
      status: 'ACTIVE',
      createdAt: createdBase,
      createdBy: '陳志豪',
      updatedAt: offsetDaysIso(-3, 9, 0),
      updatedBy: '林雅婷',
    },
    {
      id: 'CTR-004',
      siteId,
      code: 'C-2026-004',
      companyName: '精銳潔淨室空調工程有限公司',
      taxId: '80145622',
      tier: 'SUB_TIER_1',
      parentContractorId: 'CTR-001',
      representative: '周世豪',
      safetyContact: '吳欣怡',
      phone: '03-577-4012',
      email: 'ehs@jingrui-hvac.demo',
      workScope: '潔淨室 FFU 風機濾網單元、排氣風管焊接與保溫施工',
      zoneIds: ['ZONE-A', 'ZONE-C'],
      contractStartDate: offsetDateOnly(-110),
      contractEndDate: offsetDateOnly(220),
      hazardNotificationStatus: 'COMPLETED',
      status: 'ACTIVE',
      createdAt: createdBase,
      createdBy: '陳志豪',
      updatedAt: offsetDaysIso(-2, 11, 0),
      updatedBy: '林雅婷',
    },
    {
      id: 'CTR-005',
      siteId,
      code: 'C-2026-005',
      companyName: '翔順起重吊掛企業有限公司',
      taxId: '42908317',
      tier: 'SUB_TIER_1',
      parentContractorId: 'CTR-002',
      representative: '張國榮',
      safetyContact: '高志偉',
      phone: '03-577-5066',
      email: 'ops@xiangshun-crane.demo',
      workScope: '80 噸與 160 噸移動式起重機重件吊掛作業支援',
      zoneIds: ['ZONE-C', 'ZONE-B'],
      contractStartDate: offsetDateOnly(-90),
      contractEndDate: offsetDateOnly(190),
      hazardNotificationStatus: 'PENDING',
      status: 'ACTIVE',
      createdAt: createdBase,
      createdBy: '陳志豪',
      updatedAt: offsetDaysIso(-1, 16, 0),
      updatedBy: '林雅婷',
    },
    {
      id: 'CTR-006',
      siteId,
      code: 'C-2026-006',
      companyName: '安盾高空鷹架工程行',
      taxId: '91376450',
      tier: 'SUB_TIER_2',
      parentContractorId: 'CTR-004',
      representative: '蘇明宏',
      safetyContact: '邱俊傑',
      phone: '03-577-6091',
      email: 'ehs@andun-scaf.demo',
      workScope: '系統式施工架搭設、安全網安裝與臨邊護欄維護',
      zoneIds: ['ZONE-A', 'ZONE-C', 'ZONE-D'],
      contractStartDate: offsetDateOnly(-80),
      contractEndDate: offsetDateOnly(160),
      hazardNotificationStatus: 'COMPLETED',
      status: 'WARNING',
      createdAt: createdBase,
      createdBy: '陳志豪',
      updatedAt: offsetDaysIso(-1, 15, 0),
      updatedBy: '林雅婷',
    },
  ];

  // 40 Fictional Workers across the 6 contractors
  const workerSpecs: Array<{
    name: string;
    contractorId: string;
    trade: string;
    zoneId: string;
    entryStatus: WorkerEntryStatus;
    isOnSite: boolean;
    certs: string[]; // ruleIds
    certState?: 'VALID' | 'EXPIRING_SOON' | 'EXPIRED';
    trainingState?: 'COMPLETED' | 'PENDING' | 'EXPIRED';
  }> = [
    // CTR-001 宏泰機電 (9 workers)
    { name: '王志明', contractorId: 'CTR-001', trade: '電焊技工', zoneId: 'ZONE-B', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HOTWORK', 'RULE-CERT-HEIGHT'] },
    { name: '李建宏', contractorId: 'CTR-001', trade: '高壓電氣技師', zoneId: 'ZONE-B', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-ELEC', 'RULE-CERT-HOTWORK'] },
    { name: '張家豪', contractorId: 'CTR-001', trade: '機電管路工', zoneId: 'ZONE-A', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HOTWORK', 'RULE-CERT-CONFINED'] },
    { name: '陳冠宇', contractorId: 'CTR-001', trade: '電氣配線工', zoneId: 'ZONE-B', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-ELEC'], certState: 'EXPIRING_SOON' },
    { name: '林柏翰', contractorId: 'CTR-001', trade: '電焊技工', zoneId: 'ZONE-C', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HOTWORK', 'RULE-CERT-HEIGHT'] },
    { name: '黃冠廷', contractorId: 'CTR-001', trade: '廠務儀控工', zoneId: 'ZONE-A', entryStatus: 'QUALIFIED', isOnSite: false, certs: ['RULE-CERT-ELEC', 'RULE-CERT-HEIGHT'] },
    { name: '吳承恩', contractorId: 'CTR-001', trade: '機電學徒', zoneId: 'ZONE-A', entryStatus: 'PENDING_DOCS', isOnSite: false, certs: [], trainingState: 'PENDING' },
    { name: '蔡宗翰', contractorId: 'CTR-001', trade: '電焊助手', zoneId: 'ZONE-B', entryStatus: 'EXPIRED', isOnSite: false, certs: ['RULE-CERT-HOTWORK'], certState: 'EXPIRED' },
    { name: '許哲瑋', contractorId: 'CTR-001', trade: '配電盤技師', zoneId: 'ZONE-B', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-ELEC', 'RULE-CERT-CONFINED'] },

    // CTR-002 巨鼎鋼構 (7 workers)
    { name: '謝文龍', contractorId: 'CTR-002', trade: '鋼構高空組裝工', zoneId: 'ZONE-C', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HEIGHT', 'RULE-CERT-HOTWORK'] },
    { name: '鄭育誠', contractorId: 'CTR-002', trade: '鋼構電焊工', zoneId: 'ZONE-C', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HOTWORK', 'RULE-CERT-HEIGHT'], certState: 'EXPIRING_SOON' },
    { name: '郭家銘', contractorId: 'CTR-002', trade: '高空鐵工', zoneId: 'ZONE-C', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HEIGHT'] },
    { name: '楊承翰', contractorId: 'CTR-002', trade: '鋼構測量員', zoneId: 'ZONE-A', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HEIGHT'] },
    { name: '洪振維', contractorId: 'CTR-002', trade: '鋼構鎖固工', zoneId: 'ZONE-C', entryStatus: 'SUSPENDED', isOnSite: false, certs: ['RULE-CERT-HEIGHT'] },
    { name: '曾柏鈞', contractorId: 'CTR-002', trade: '屋頂作業領班', zoneId: 'ZONE-C', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HEIGHT', 'RULE-CERT-LIFTING'] },
    { name: '邱耀宗', contractorId: 'CTR-002', trade: '氣割作業員', zoneId: 'ZONE-C', entryStatus: 'PENDING_REVIEW', isOnSite: false, certs: ['RULE-CERT-HOTWORK'] },

    // CTR-003 永固營造 (7 workers)
    { name: '林宏達', contractorId: 'CTR-003', trade: '開挖作業主管', zoneId: 'ZONE-D', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-EXCAVATION', 'RULE-CERT-CONFINED'] },
    { name: '周志遠', contractorId: 'CTR-003', trade: '怪手操作手', zoneId: 'ZONE-D', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-EXCAVATION'] },
    { name: '葉明憲', contractorId: 'CTR-003', trade: '擋土支撐工', zoneId: 'ZONE-D', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-EXCAVATION', 'RULE-CERT-CONFINED'] },
    { name: '羅俊良', contractorId: 'CTR-003', trade: '局限空間監視員', zoneId: 'ZONE-D', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-CONFINED'], certState: 'EXPIRING_SOON' },
    { name: '高維辰', contractorId: 'CTR-003', trade: '模板木工', zoneId: 'ZONE-D', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-EXCAVATION'] },
    { name: '彭建文', contractorId: 'CTR-003', trade: '鋼筋綁紮工', zoneId: 'ZONE-D', entryStatus: 'QUALIFIED', isOnSite: false, certs: ['RULE-CERT-EXCAVATION'] },
    { name: '簡佑霖', contractorId: 'CTR-003', trade: '土木雜工', zoneId: 'ZONE-D', entryStatus: 'EXPIRED', isOnSite: false, certs: [], trainingState: 'EXPIRED' },

    // CTR-004 精銳空調 (6 workers)
    { name: '周明哲', contractorId: 'CTR-004', trade: '風管焊接技師', zoneId: 'ZONE-A', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HOTWORK', 'RULE-CERT-HEIGHT'] },
    { name: '吳彥廷', contractorId: 'CTR-004', trade: '潔淨室空調工', zoneId: 'ZONE-A', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HEIGHT'] },
    { name: '徐國華', contractorId: 'CTR-004', trade: '冰水管路工', zoneId: 'ZONE-A', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HOTWORK'] },
    { name: '孫偉傑', contractorId: 'CTR-004', trade: '風機安裝技師', zoneId: 'ZONE-C', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HEIGHT', 'RULE-CERT-LIFTING'] },
    { name: '馬凱翔', contractorId: 'CTR-004', trade: '空調保溫工', zoneId: 'ZONE-A', entryStatus: 'PENDING_DOCS', isOnSite: false, certs: [], trainingState: 'PENDING' },
    { name: '呂冠儒', contractorId: 'CTR-004', trade: '排氣風管工', zoneId: 'ZONE-C', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HEIGHT', 'RULE-CERT-CONFINED'] },

    // CTR-005 翔順起重 (5 workers)
    { name: '張世杰', contractorId: 'CTR-005', trade: '移動式起重機操作手', zoneId: 'ZONE-C', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-LIFTING'] },
    { name: '高銘德', contractorId: 'CTR-005', trade: '吊掛作業指揮手', zoneId: 'ZONE-C', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-LIFTING'] },
    { name: '傅建仁', contractorId: 'CTR-005', trade: '重件索具工', zoneId: 'ZONE-B', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-LIFTING'], certState: 'EXPIRING_SOON' },
    { name: '游智翔', contractorId: 'CTR-005', trade: '吊車操作副手', zoneId: 'ZONE-C', entryStatus: 'QUALIFIED', isOnSite: false, certs: ['RULE-CERT-LIFTING'] },
    { name: '莊勝凱', contractorId: 'CTR-005', trade: '吊掛戒護員', zoneId: 'ZONE-B', entryStatus: 'PENDING_REVIEW', isOnSite: false, certs: [] },

    // CTR-006 安盾鷹架 (6 workers)
    { name: '蘇家榮', contractorId: 'CTR-006', trade: '施工架組配主管', zoneId: 'ZONE-A', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HEIGHT'] },
    { name: '邱俊宇', contractorId: 'CTR-006', trade: '鷹架搭設工', zoneId: 'ZONE-C', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HEIGHT'] },
    { name: '施文凱', contractorId: 'CTR-006', trade: '安全網安裝工', zoneId: 'ZONE-C', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HEIGHT'] },
    { name: '江承達', contractorId: 'CTR-006', trade: '臨邊防護技工', zoneId: 'ZONE-D', entryStatus: 'QUALIFIED', isOnSite: true, certs: ['RULE-CERT-HEIGHT'] },
    { name: '賴品丞', contractorId: 'CTR-006', trade: '鷹架材料搬運工', zoneId: 'ZONE-A', entryStatus: 'QUALIFIED', isOnSite: false, certs: ['RULE-CERT-HEIGHT'] },
    { name: '潘志威', contractorId: 'CTR-006', trade: '鷹架實習工', zoneId: 'ZONE-A', entryStatus: 'EXPIRED', isOnSite: false, certs: ['RULE-CERT-HEIGHT'], certState: 'EXPIRED' },
  ];

  const workers: Worker[] = [];
  const certificates: WorkerCertificate[] = [];
  const trainings: TrainingRecord[] = [];
  let certSeq = 1;
  let trnSeq = 1;

  workerSpecs.forEach((spec, idx) => {
    const num = String(idx + 1).padStart(3, '0');
    const workerId = `WRK-${num}`;
    workers.push({
      id: workerId,
      siteId,
      employeeCode: `FAB-${num}`,
      name: spec.name,
      contractorId: spec.contractorId,
      trade: spec.trade,
      zoneId: spec.zoneId,
      phone: `09${String(12 + (idx % 75)).padStart(2, '0')}-${String(100 + idx * 7).slice(0, 3)}-${String(200 + idx * 13).slice(0, 3)}`,
      bloodType: ['A', 'B', 'O', 'AB'][idx % 4],
      emergencyContact: `${spec.name.slice(0, 1)}家屬 0988-${String(100 + idx).padStart(3, '0')}-889`,
      entryStatus: spec.entryStatus,
      isOnSite: spec.isOnSite,
      todayCheckInAt: spec.isOnSite ? offsetDaysIso(0, 7, 30 + (idx % 28)) : null,
      todayCheckOutAt: null,
      qrToken: `SAFESITE-QR-${workerId}-FABX1`,
      status: spec.entryStatus,
      createdAt: offsetDaysIso(-40 + (idx % 15), 9, 0),
      createdBy: '林雅婷',
      updatedAt: offsetDaysIso(-1, 16, 0),
      updatedBy: '林雅婷',
    });

    // General safety training for each worker
    const trnStatus = spec.trainingState ?? 'COMPLETED';
    trainings.push({
      id: `TRN-${String(trnSeq++).padStart(3, '0')}`,
      workerId,
      ruleId: 'RULE-TRN-GENERAL',
      courseName: '一般安全衛生入場教育訓練',
      trainer: '林雅婷 (EHS)',
      completedDate: trnStatus === 'PENDING' ? null : offsetDateOnly(trnStatus === 'EXPIRED' ? -390 : -120 + (idx % 90)),
      expiryDate:
        trnStatus === 'PENDING'
          ? null
          : trnStatus === 'EXPIRED'
            ? offsetDateOnly(-25)
            : offsetDateOnly(idx % 9 === 0 ? 18 : 240),
      hours: 6,
      status: trnStatus,
      createdAt: createdBase,
      createdBy: '林雅婷',
      updatedAt: createdBase,
      updatedBy: '林雅婷',
    });

    // Special certificates / training records
    spec.certs.forEach((ruleId) => {
      const rule = DEFAULT_QUALIFICATION_RULES.find((r) => r.id === ruleId);
      if (!rule) return;

      const state = spec.certState ?? 'VALID';
      const expiryDate = !rule.requiresExpiry
        ? null
        : state === 'EXPIRED'
          ? offsetDateOnly(-14)
          : state === 'EXPIRING_SOON'
            ? offsetDateOnly(15)
            : offsetDateOnly(420);

      if (rule.category === 'CERTIFICATE') {
        certificates.push({
          id: `CERT-${String(certSeq++).padStart(3, '0')}`,
          workerId,
          ruleId,
          certificateName: rule.name,
          certificateNo: `${rule.code}-${2024 + (idx % 2)}-${String(certSeq * 17).padStart(4, '0')}`,
          issuer: '職安技能檢定示範中心',
          issuedDate: offsetDateOnly(-300),
          expiryDate,
          status: state,
          createdAt: createdBase,
          createdBy: '林雅婷',
          updatedAt: createdBase,
          updatedBy: '林雅婷',
        });
      } else {
        trainings.push({
          id: `TRN-${String(trnSeq++).padStart(3, '0')}`,
          workerId,
          ruleId,
          courseName: rule.name,
          trainer: '工安實務訓練中心（示範）',
          completedDate: offsetDateOnly(-180),
          expiryDate,
          hours: 8,
          status: state === 'EXPIRED' ? 'EXPIRED' : 'COMPLETED',
          createdAt: createdBase,
          createdBy: '林雅婷',
          updatedAt: createdBase,
          updatedBy: '林雅婷',
        });
      }
    });
  });

  // 15 High-Risk Work Permits across all 6 work types and diverse statuses
  const permitSeedSpecs: Array<{
    permitNo: string;
    title: string;
    workTypes: PermitWorkType[];
    contractorId: string;
    zoneId: string;
    locationDetail: string;
    startOffsetDays: number;
    startHour: number;
    endOffsetDays: number;
    endHour: number;
    supervisorName: string;
    workerIds: string[];
    status: PermitStatus;
    hazards: string;
    measures: string;
  }> = [
    {
      permitNo: 'PTW-2026-001',
      title: 'CUB 棟 2F 冰水幹管法蘭電焊作業',
      workTypes: ['HOT_WORK'],
      contractorId: 'CTR-001',
      zoneId: 'ZONE-B',
      locationDetail: 'CUB 2F 冰水主機房東側管架 B-12',
      startOffsetDays: 0,
      startHour: 8,
      endOffsetDays: 0,
      endHour: 17,
      supervisorName: '王建國',
      workerIds: ['WRK-001', 'WRK-002'],
      status: 'IN_PROGRESS',
      hazards: '電焊火花引燃保溫材、焊接煙塵、電焊機感電',
      measures: '鋪設防火毯、配置 2 支乾粉滅火器、指派專責監火員、使用漏電斷路器',
    },
    {
      permitNo: 'PTW-2026-002',
      title: 'FAB 屋頂排氣風車基座高處焊接與吊掛',
      workTypes: ['WORK_AT_HEIGHT', 'LIFTING', 'HOT_WORK'],
      contractorId: 'CTR-002',
      zoneId: 'ZONE-C',
      locationDetail: 'FAB RF 屋頂北側排氣區 C-04',
      startOffsetDays: 0,
      startHour: 9,
      endOffsetDays: 0,
      endHour: 18,
      supervisorName: '謝志銘',
      workerIds: ['WRK-010', 'WRK-015'],
      status: 'PENDING_APPROVAL',
      hazards: '高空墜落、物體飛落、重件吊掛擺動撞擊、火花引燃防水層',
      measures: '雙掛鉤安全帶確實繫掛、下方拉設 15m 警戒區、風速大於 10m/s 停止吊掛',
    },
    {
      permitNo: 'PTW-2026-003',
      title: 'B2 共同管溝排水管接頭局限空間作業',
      workTypes: ['CONFINED_SPACE'],
      contractorId: 'CTR-003',
      zoneId: 'ZONE-D',
      locationDetail: '外圍南側 B2 人孔 MH-07 至 MH-08',
      startOffsetDays: 0,
      startHour: 8,
      endOffsetDays: 0,
      endHour: 16,
      supervisorName: '林慶祥',
      workerIds: ['WRK-017', 'WRK-019', 'WRK-020'],
      status: 'IN_PROGRESS',
      hazards: '缺氧、硫化氫或一氧化碳中毒、進出受限導致救援困難',
      measures: '連續四用氣體偵測、強制送風換氣、人孔口專人監視與進出登錄、三腳架備便',
    },
    {
      permitNo: 'PTW-2026-004',
      title: 'CUB 1F 22.8kV 變電盤檢修與 LOTO 隔離',
      workTypes: ['ELECTRICAL'],
      contractorId: 'CTR-001',
      zoneId: 'ZONE-B',
      locationDetail: 'CUB 1F 高壓配電室盤面 HV-03',
      startOffsetDays: 0,
      startHour: 13,
      endOffsetDays: 0,
      endHour: 17,
      supervisorName: '王建國',
      workerIds: ['WRK-002', 'WRK-009'],
      status: 'APPROVED',
      hazards: '高壓感電、電弧閃光灼傷、誤送電風險',
      measures: '落實斷電 LOTO 上鎖掛牌、檢電接地、穿戴耐壓絕緣手套與電弧面罩',
    },
    {
      permitNo: 'PTW-2026-005',
      title: '外圍雨水滯洪池管溝 2.5m 深度開挖',
      workTypes: ['EXCAVATION'],
      contractorId: 'CTR-003',
      zoneId: 'ZONE-D',
      locationDetail: '西側道路旁管溝段 D-105 ~ D-140',
      startOffsetDays: 0,
      startHour: 8,
      endOffsetDays: 0,
      endHour: 17,
      supervisorName: '林慶祥',
      workerIds: ['WRK-017', 'WRK-018', 'WRK-019'],
      status: 'IN_PROGRESS',
      hazards: '土方崩塌、誤挖既有電力管線、車輛墜入開挖面',
      measures: '設置鋼板樁擋土支撐、人工試挖探管、周邊圍籬與夜間警示燈',
    },
    {
      permitNo: 'PTW-2026-006',
      title: '潔淨室 3F 夾層排氣風管高處吊裝與焊接',
      workTypes: ['WORK_AT_HEIGHT', 'HOT_WORK'],
      contractorId: 'CTR-004',
      zoneId: 'ZONE-A',
      locationDetail: 'FAB 3F 潔淨室東側夾層 A-22',
      startOffsetDays: 0,
      startHour: 10,
      endOffsetDays: 0,
      endHour: 18,
      supervisorName: '周世豪',
      workerIds: ['WRK-024'],
      status: 'PENDING_APPROVAL',
      hazards: '高架作業墜落、焊渣掉落損傷無塵地板或引燃包材',
      measures: '合格鋁合金工作台附踢腳板、接火盆防渣、雙人監護',
    },
    {
      permitNo: 'PTW-2026-007',
      title: '160T 移動式起重機屋頂冰水塔重件吊掛',
      workTypes: ['LIFTING'],
      contractorId: 'CTR-005',
      zoneId: 'ZONE-C',
      locationDetail: '北側吊裝平台吊車位 CR-02',
      startOffsetDays: 0,
      startHour: 9,
      endOffsetDays: 0,
      endHour: 15,
      supervisorName: '張國榮',
      workerIds: ['WRK-030', 'WRK-031'],
      status: 'APPROVED',
      hazards: '吊車支腳下陷翻覆、吊索斷裂、旋轉半徑碰撞人員',
      measures: '鋪設 25mm 鋪路鋼板、支腳全伸、專職無線電指揮手、下方淨空管制',
    },
    {
      permitNo: 'PTW-2026-008',
      title: '潔淨室 4F 挑空區安全網與外牆鷹架搭設',
      workTypes: ['WORK_AT_HEIGHT'],
      contractorId: 'CTR-006',
      zoneId: 'ZONE-A',
      locationDetail: 'FAB 4F 西側挑空區 A-08',
      startOffsetDays: 0,
      startHour: 8,
      endOffsetDays: 0,
      endHour: 17,
      supervisorName: '蘇明宏',
      workerIds: ['WRK-035', 'WRK-036', 'WRK-037'],
      status: 'PENDING_COMPLETION',
      hazards: '搭設過程墜落、鷹架構件掉落傷人',
      measures: '先行拉設母索與防墜器、構件傳遞使用吊袋、禁止拋擲',
    },
    {
      permitNo: 'PTW-2026-009',
      title: 'CUB 棟匯流排槽穿牆切割動火作業',
      workTypes: ['HOT_WORK', 'ELECTRICAL'],
      contractorId: 'CTR-001',
      zoneId: 'ZONE-B',
      locationDetail: 'CUB 2F 匯流排通道 B-05',
      startOffsetDays: 1,
      startHour: 8,
      endOffsetDays: 1,
      endHour: 17,
      supervisorName: '王建國',
      workerIds: ['WRK-002', 'WRK-009'],
      status: 'DRAFT',
      hazards: '鄰近帶電盤體感電、火花穿透防火區劃',
      measures: '事前斷電掛牌、穿牆孔暫時防火封堵、備妥二氧化碳滅火器',
    },
    {
      permitNo: 'PTW-2026-010',
      title: '屋頂西側鋼構大梁補焊作業',
      workTypes: ['HOT_WORK', 'WORK_AT_HEIGHT'],
      contractorId: 'CTR-002',
      zoneId: 'ZONE-C',
      locationDetail: 'FAB RF 西側桁架 C-11',
      startOffsetDays: -1,
      startHour: 8,
      endOffsetDays: -1,
      endHour: 17,
      supervisorName: '謝志銘',
      workerIds: ['WRK-010', 'WRK-011'],
      status: 'CLOSED',
      hazards: '高空墜落、焊渣引燃下方施工雜物',
      measures: '高空安全帶、防渣接火布、收工後巡查 60 分鐘確認無餘燼',
    },
    {
      permitNo: 'PTW-2026-011',
      title: '集水井內部防水塗佈局限空間作業',
      workTypes: ['CONFINED_SPACE'],
      contractorId: 'CTR-003',
      zoneId: 'ZONE-D',
      locationDetail: '南側廢水收集井 Pit-03',
      startOffsetDays: -2,
      startHour: 8,
      endOffsetDays: -2,
      endHour: 16,
      supervisorName: '林慶祥',
      workerIds: ['WRK-017', 'WRK-019', 'WRK-020'],
      status: 'CLOSED',
      hazards: '有機溶劑揮發爆炸與中毒、缺氧',
      measures: '防爆型通風機持續抽送風、配戴有機濾毒罐、連續氣體偵測',
    },
    {
      permitNo: 'PTW-2026-012',
      title: '屋頂排風機吊裝作業（強風暫停中）',
      workTypes: ['LIFTING', 'WORK_AT_HEIGHT'],
      contractorId: 'CTR-004',
      zoneId: 'ZONE-C',
      locationDetail: 'FAB RF 中央排氣平台 C-02',
      startOffsetDays: 0,
      startHour: 8,
      endOffsetDays: 0,
      endHour: 17,
      supervisorName: '周世豪',
      workerIds: ['WRK-027'],
      status: 'SUSPENDED',
      hazards: '陣風過大造成吊物擺盪失控',
      measures: '即時監測風速，超過 10m/s 立即暫停並固定機組',
    },
    {
      permitNo: 'PTW-2026-013',
      title: 'CUB 棟變壓器基礎重件吊運',
      workTypes: ['LIFTING'],
      contractorId: 'CTR-005',
      zoneId: 'ZONE-B',
      locationDetail: 'CUB 1F 西側卸貨平台 B-01',
      startOffsetDays: -1,
      startHour: 9,
      endOffsetDays: -1,
      endHour: 16,
      supervisorName: '張國榮',
      workerIds: ['WRK-030', 'WRK-032'],
      status: 'OVERDUE',
      hazards: '吊具過載與人員誤入旋轉區',
      measures: '吊裝作業計畫審核、警戒圍籬及指揮哨音',
    },
    {
      permitNo: 'PTW-2026-014',
      title: '潔淨室 3F 分電箱迴路測試（退回補件）',
      workTypes: ['ELECTRICAL'],
      contractorId: 'CTR-001',
      zoneId: 'ZONE-A',
      locationDetail: 'FAB 3F 配電間 A-03',
      startOffsetDays: 1,
      startHour: 9,
      endOffsetDays: 1,
      endHour: 16,
      supervisorName: '王建國',
      workerIds: ['WRK-002', 'WRK-004'],
      status: 'RETURNED',
      hazards: '誤觸帶電端子、短路火花',
      measures: 'LOTO 斷電掛牌、單線圖確認、絕緣工具操作',
    },
    {
      permitNo: 'PTW-2026-015',
      title: '屋頂東南側鷹架外掛改搭作業',
      workTypes: ['WORK_AT_HEIGHT'],
      contractorId: 'CTR-006',
      zoneId: 'ZONE-C',
      locationDetail: 'FAB RF 東南角 C-15',
      startOffsetDays: 0,
      startHour: 13,
      endOffsetDays: 0,
      endHour: 17,
      supervisorName: '蘇明宏',
      workerIds: ['WRK-035', 'WRK-036'],
      status: 'PENDING_APPROVAL',
      hazards: '臨邊開口墜落與工具滑落',
      measures: '設置雙層護欄、工具防墜繩、全程配掛背負式安全帶',
    },
  ];

  const permits: WorkPermit[] = permitSeedSpecs.map((spec, idx) => {
    const id = `PTW-${String(idx + 1).padStart(3, '0')}`;
    const createdAt = offsetDaysIso(spec.startOffsetDays - 1, 14, 0);
    const checklists = buildChecklistsForTypes(
      spec.workTypes,
      spec.status === 'DRAFT' ? 'UNCHECKED' : 'PASS'
    );
    const approvals: WorkPermit['approvals'] = [];

    if (spec.status !== 'DRAFT') {
      approvals.push({
        id: `APR-${idx}-1`,
        action: 'SUBMIT',
        fromStatus: 'DRAFT',
        toStatus: 'PENDING_APPROVAL',
        actorName: spec.supervisorName,
        actorRole: 'CONTRACTOR',
        timestamp: offsetDaysIso(spec.startOffsetDays - 1, 15, 30),
        comment: '已完成作業前檢核並送交工安審核',
      });
    }
    if (spec.status === 'RETURNED') {
      approvals.push({
        id: `APR-${idx}-2`,
        action: 'RETURN',
        fromStatus: 'PENDING_APPROVAL',
        toStatus: 'RETURNED',
        actorName: '林雅婷',
        actorRole: 'EHS_OFFICER',
        timestamp: offsetDaysIso(0, 8, 20),
        comment: '請補充單線圖斷電點位編號與檢電程序說明後再送審',
      });
    }
    if (['APPROVED', 'IN_PROGRESS', 'SUSPENDED', 'PENDING_COMPLETION', 'CLOSED', 'OVERDUE'].includes(spec.status)) {
      approvals.push({
        id: `APR-${idx}-2`,
        action: 'APPROVE',
        fromStatus: 'PENDING_APPROVAL',
        toStatus: 'APPROVED',
        actorName: '林雅婷',
        actorRole: 'EHS_OFFICER',
        timestamp: offsetDaysIso(spec.startOffsetDays, 7, 45),
        comment: '人員資格與安全檢查表查驗合格，核准依規定施工',
      });
    }
    if (['IN_PROGRESS', 'SUSPENDED', 'PENDING_COMPLETION', 'CLOSED', 'OVERDUE'].includes(spec.status)) {
      approvals.push({
        id: `APR-${idx}-3`,
        action: 'START',
        fromStatus: 'APPROVED',
        toStatus: 'IN_PROGRESS',
        actorName: spec.supervisorName,
        actorRole: 'CONTRACTOR',
        timestamp: offsetDaysIso(spec.startOffsetDays, spec.startHour, 10),
        comment: '現場工具箱會議完成，開始進場施工',
      });
    }
    if (spec.status === 'SUSPENDED') {
      approvals.push({
        id: `APR-${idx}-4`,
        action: 'SUSPEND',
        fromStatus: 'IN_PROGRESS',
        toStatus: 'SUSPENDED',
        actorName: '林雅婷',
        actorRole: 'EHS_OFFICER',
        timestamp: offsetDaysIso(0, 10, 40),
        comment: '屋頂瞬時陣風達 11.4 m/s，依安全規範暫停吊掛與高空作業',
      });
    }
    if (spec.status === 'PENDING_COMPLETION' || spec.status === 'CLOSED') {
      approvals.push({
        id: `APR-${idx}-4`,
        action: 'SUBMIT_COMPLETION',
        fromStatus: 'IN_PROGRESS',
        toStatus: 'PENDING_COMPLETION',
        actorName: spec.supervisorName,
        actorRole: 'CONTRACTOR',
        timestamp: offsetDaysIso(spec.endOffsetDays, spec.endHour - 1, 30),
        comment: '現場施工完畢並清理復原，提請工安人員完工確認',
      });
    }
    if (spec.status === 'CLOSED') {
      approvals.push({
        id: `APR-${idx}-5`,
        action: 'CONFIRM_CLOSE',
        fromStatus: 'PENDING_COMPLETION',
        toStatus: 'CLOSED',
        actorName: '林雅婷',
        actorRole: 'EHS_OFFICER',
        timestamp: offsetDaysIso(spec.endOffsetDays, spec.endHour, 5),
        comment: '現場巡查無餘燼及殘留危害，准予結案',
      });
    }

    return {
      id,
      siteId,
      permitNo: spec.permitNo,
      title: spec.title,
      workTypes: spec.workTypes,
      contractorId: spec.contractorId,
      zoneId: spec.zoneId,
      locationDetail: spec.locationDetail,
      startTime: offsetDaysIso(spec.startOffsetDays, spec.startHour, 0),
      endTime: offsetDaysIso(spec.endOffsetDays, spec.endHour, 0),
      supervisorName: spec.supervisorName,
      supervisorPhone: '0921-555-80' + String(idx % 10),
      workerIds: spec.workerIds,
      workDescription: `${spec.title}，依施工圖說與核定作業程序執行。`,
      potentialHazards: spec.hazards,
      safetyMeasures: spec.measures,
      emergencyMeasures: '發生異常立即停止作業、通報工安戰情室分機 #9119，啟動區域撤離與緊急救援。',
      checklists,
      approvals,
      completionRemark: spec.status === 'CLOSED' ? '現場復原完畢，無異常殘留。' : '',
      completedAt: spec.status === 'CLOSED' ? offsetDaysIso(spec.endOffsetDays, spec.endHour, 0) : null,
      closedBy: spec.status === 'CLOSED' ? '林雅婷' : null,
      status: spec.status,
      createdAt,
      createdBy: spec.supervisorName,
      updatedAt: approvals[approvals.length - 1]?.timestamp ?? createdAt,
      updatedBy: approvals[approvals.length - 1]?.actorName ?? spec.supervisorName,
    };
  });

  // 10 Hazard Notifications (consistent with contractors)
  const hazardNotifications: HazardNotification[] = Array.from({ length: 10 }, (_, i) => {
    const contractor = contractors[i % contractors.length];
    const zone = zones[i % zones.length];
    const signed = i !== 4;
    return {
      id: `HN-${String(i + 1).padStart(3, '0')}`,
      siteId,
      code: `HN-2026-${String(i + 1).padStart(3, '0')}`,
      contractorId: contractor.id,
      zoneId: zone.id,
      workLocation: `${zone.name} ${zone.floorOrArea}`,
      workContent: contractor.workScope,
      hazards: ['高處墜落與開口危害', '感電與臨時用電風險', '交叉作業物體飛落'],
      protectiveMeasures: ['雙掛鉤背負式安全帶', '漏電斷路器與定期檢點', '作業下方安全圍籬與管制'],
      notifiedDate: offsetDateOnly(-30 + i * 3),
      notifiedBy: '林雅婷',
      contractorSignedBy: signed ? contractor.representative : null,
      contractorSignedAt: signed ? offsetDaysIso(-29 + i * 3, 10, 0) : null,
      status: signed ? 'SIGNED' : 'DRAFT',
      createdAt: offsetDaysIso(-30 + i * 3, 9, 0),
      createdBy: '林雅婷',
      updatedAt: offsetDaysIso(-29 + i * 3, 10, 0),
      updatedBy: signed ? contractor.representative : '林雅婷',
    };
  });

  // 5 Toolbox Meetings
  const toolboxMeetings: ToolboxMeeting[] = Array.from({ length: 5 }, (_, i) => {
    const contractor = contractors[i % contractors.length];
    const zone = zones[i % zones.length];
    const attendeeWorkerIds = workers
      .filter((w) => w.contractorId === contractor.id && w.entryStatus === 'QUALIFIED')
      .slice(0, 4)
      .map((w) => w.id);
    return {
      id: `TBM-${String(i + 1).padStart(3, '0')}`,
      siteId,
      code: `TBM-2026-${String(i + 1).padStart(3, '0')}`,
      meetingDate: offsetDateOnly(-i),
      contractorId: contractor.id,
      zoneId: zone.id,
      leaderName: contractor.representative,
      dailyWorkItems: `${zone.code} 區例行施工與高風險作業前安全勤前教育`,
      hazardsAndPrecautions: '確認個人防護具配戴完整、高處作業繫掛安全帶、機具線路架高防潮。',
      attendeeWorkerIds,
      photoIds: [],
      status: 'COMPLETED',
      createdAt: offsetDaysIso(-i, 7, 50),
      createdBy: contractor.representative,
      updatedAt: offsetDaysIso(-i, 8, 5),
      updatedBy: contractor.representative,
    };
  });

  // 3 Coordination Meetings
  const coordinationMeetings: CoordinationMeeting[] = [
    {
      id: 'CM-001',
      siteId,
      code: 'CM-2026-W50',
      meetingDate: offsetDateOnly(-10),
      chairperson: '陳志豪',
      participatingContractorIds: ['CTR-001', 'CTR-002', 'CTR-003', 'CTR-004'],
      coordinationItems: '協調 Zone-A 與 Zone-C 屋頂排氣管路與鋼構吊裝之時段分流。',
      crossWorkRisks: '上下層同時施工有物體飛落及焊接火花掉落風險，須採錯時作業與防護棚隔離。',
      actionItems: [
        { id: 'ACT-1', description: '完成 Zone-C 吊裝期間下方通道封閉公告', owner: '謝志銘', dueDate: offsetDateOnly(-7), completed: true },
        { id: 'ACT-2', description: '確認潔淨室夾層臨時用電盤漏電斷路器巡檢表', owner: '王建國', dueDate: offsetDateOnly(2), completed: false },
      ],
      status: 'COMPLETED',
      createdAt: offsetDaysIso(-10, 14, 0),
      createdBy: '陳志豪',
      updatedAt: offsetDaysIso(-10, 16, 0),
      updatedBy: '陳志豪',
    },
    {
      id: 'CM-002',
      siteId,
      code: 'CM-2026-W51',
      meetingDate: offsetDateOnly(-3),
      chairperson: '林雅婷',
      participatingContractorIds: ['CTR-001', 'CTR-002', 'CTR-005', 'CTR-006'],
      coordinationItems: '檢討屋頂強風作業停工標準、施工架驗收標示牌管理及吊車入場動線。',
      crossWorkRisks: '160T 吊車進駐時影響廠務棟卸貨動線，需專人交管。',
      actionItems: [
        { id: 'ACT-3', description: '全面檢核 Zone-A/C 施工架綠色合格牌', owner: '蘇明宏', dueDate: offsetDateOnly(1), completed: false },
      ],
      status: 'COMPLETED',
      createdAt: offsetDaysIso(-3, 14, 0),
      createdBy: '林雅婷',
      updatedAt: offsetDaysIso(-3, 15, 30),
      updatedBy: '林雅婷',
    },
    {
      id: 'CM-003',
      siteId,
      code: 'CM-2026-W52',
      meetingDate: offsetDateOnly(0),
      chairperson: '陳志豪',
      participatingContractorIds: ['CTR-001', 'CTR-002', 'CTR-003', 'CTR-004', 'CTR-005', 'CTR-006'],
      coordinationItems: '本週高風險作業總排程、局限空間與開挖區交叉進出管制會議。',
      crossWorkRisks: 'Zone-D 開挖機具進出頻繁，加強人車分道與盲區指揮。',
      actionItems: [
        { id: 'ACT-4', description: '補齊翔順起重危害告知簽署文件', owner: '張國榮', dueDate: offsetDateOnly(1), completed: false },
      ],
      status: 'COMPLETED',
      createdAt: offsetDaysIso(0, 8, 30),
      createdBy: '陳志豪',
      updatedAt: offsetDaysIso(0, 9, 15),
      updatedBy: '陳志豪',
    },
  ];

  // 10 Safety Inspections
  const inspections: SafetyInspection[] = Array.from({ length: 10 }, (_, i) => {
    const zone = zones[i % zones.length];
    const contractor = contractors[i % contractors.length];
    const hasAbnormal = i % 2 === 0;
    return {
      id: `INS-${String(i + 1).padStart(3, '0')}`,
      siteId,
      inspectionNo: `INS-2026-${String(i + 1).padStart(3, '0')}`,
      inspectionDate: offsetDateOnly(-(9 - i)),
      inspectorName: i % 3 === 0 ? '陳志豪' : '林雅婷',
      zoneId: zone.id,
      contractorId: contractor.id,
      inspectionType: (['DAILY_PATROL', 'SPECIAL_HIGH_RISK', 'JOINT_AUDIT', 'PRE_WORK'] as const)[i % 4],
      items: [
        {
          id: `INS-ITEM-${i}-1`,
          category: 'FALL_PROTECTION',
          itemName: '臨邊開口護欄、中欄杆與踢腳板設置完整度',
          result: hasAbnormal ? 'ABNORMAL' : 'NORMAL',
          abnormalDescription: hasAbnormal ? '發現樓板管井開口護欄缺漏橫桿，具墜落危害' : '',
          linkedDefectId: hasAbnormal ? `DEF-${String((i % 10) + 1).padStart(3, '0')}` : null,
        },
        {
          id: `INS-ITEM-${i}-2`,
          category: 'ELECTRICAL_HAZARD',
          itemName: '臨時用電分電箱接地、漏電斷路器與電線架高',
          result: 'NORMAL',
          abnormalDescription: '',
          linkedDefectId: null,
        },
        {
          id: `INS-ITEM-${i}-3`,
          category: 'PPE',
          itemName: '現場作業人員安全帽、反光背心及安全帶配戴',
          result: i === 5 ? 'ABNORMAL' : 'NORMAL',
          abnormalDescription: i === 5 ? '1 名人員於高架平台作業未將安全帶掛鉤確實勾掛於母索' : '',
          linkedDefectId: null,
        },
        {
          id: `INS-ITEM-${i}-4`,
          category: 'HOUSEKEEPING',
          itemName: '通道淨空、物料堆置與消防器材前無遮擋',
          result: 'NORMAL',
          abnormalDescription: '',
          linkedDefectId: null,
        },
      ],
      photoIds: [],
      summary: hasAbnormal
        ? '巡檢發現臨邊防護異常項目，已現場要求立即改善並開立缺失案件追蹤。'
        : '本次工區安全巡檢整體符合規範，持續維持。',
      status: 'COMPLETED',
      createdAt: offsetDaysIso(-(9 - i), 10, 30),
      createdBy: i % 3 === 0 ? '陳志豪' : '林雅婷',
      updatedAt: offsetDaysIso(-(9 - i), 11, 0),
      updatedBy: '林雅婷',
    };
  });

  // 20 Safety Defects across all 10 defect types, statuses, and last 7 days for rich Dashboard charts
  const defectSpecs: Array<{
    foundOffsetDays: number;
    dueOffsetDays: number;
    zoneId: string;
    location: string;
    defectType: DefectType;
    description: string;
    hazard: string;
    riskLevel: RiskLevel;
    contractorId: string;
    responsible: string;
    status: DefectStatus;
    closedOffsetDays?: number;
    isolation?: boolean;
    suspended?: boolean;
  }> = [
    { foundOffsetDays: -6, dueOffsetDays: -3, zoneId: 'ZONE-A', location: 'FAB 3F 管井開口 A-14', defectType: 'FALL_PROTECTION', description: '樓板管井開口覆蓋板未固定且缺少安全護欄', hazard: '人員踩空墜落 4.5 公尺高度', riskLevel: 'CRITICAL', contractorId: 'CTR-006', responsible: '蘇明宏', status: 'CLOSED', closedOffsetDays: -4, isolation: true, suspended: true },
    { foundOffsetDays: -6, dueOffsetDays: -2, zoneId: 'ZONE-B', location: 'CUB 1F 臨時配電箱 TP-04', defectType: 'ELECTRICAL_HAZARD', description: '延長線浸泡於積水地面且外皮局部破損', hazard: '漏電造成作業人員感電', riskLevel: 'HIGH', contractorId: 'CTR-001', responsible: '王建國', status: 'CLOSED', closedOffsetDays: -3, isolation: true },
    { foundOffsetDays: -5, dueOffsetDays: -1, zoneId: 'ZONE-C', location: '屋頂北側吊裝區 C-02', defectType: 'LIFTING_OPERATION', description: '吊掛警示圍籬開口未派人看守，非作業人員穿越', hazard: '吊物掉落砸傷人員', riskLevel: 'CRITICAL', contractorId: 'CTR-005', responsible: '張國榮', status: 'IN_PROGRESS', isolation: true, suspended: true },
    { foundOffsetDays: -5, dueOffsetDays: -2, zoneId: 'ZONE-B', location: 'CUB 2F 焊切作業區 B-09', defectType: 'HOT_WORK', description: '動火點下方未鋪設防火毯，鄰近堆放紙箱包材', hazard: '焊渣引燃可燃物引發火災', riskLevel: 'HIGH', contractorId: 'CTR-001', responsible: '王建國', status: 'CLOSED', closedOffsetDays: -2 },
    { foundOffsetDays: -4, dueOffsetDays: -1, zoneId: 'ZONE-C', location: '屋頂鋼構平台 C-07', defectType: 'PPE', description: '兩名鐵工人員未扣妥安全帽頤帶且未穿反光背心', hazard: '高處帽體滑落與機械視線盲區碰撞', riskLevel: 'MEDIUM', contractorId: 'CTR-002', responsible: '謝志銘', status: 'PENDING_REVIEW' },
    { foundOffsetDays: -4, dueOffsetDays: -1, zoneId: 'ZONE-A', location: 'FAB 4F 系統架區 A-09', defectType: 'SCAFFOLDING', description: '施工架二層踏板間隙過大且缺少踢腳板', hazard: '人員踩空或手工具墜落傷人', riskLevel: 'HIGH', contractorId: 'CTR-006', responsible: '蘇明宏', status: 'ASSIGNED', isolation: true },
    { foundOffsetDays: -4, dueOffsetDays: 0, zoneId: 'ZONE-D', location: '外圍管溝西段 D-112', defectType: 'EQUIPMENT', description: '手提式砂輪機未裝設防爆護罩', hazard: '砂輪片破裂飛濺割傷眼睛及身體', riskLevel: 'HIGH', contractorId: 'CTR-003', responsible: '林慶祥', status: 'CLOSED', closedOffsetDays: -1 },
    { foundOffsetDays: -3, dueOffsetDays: 1, zoneId: 'ZONE-B', location: 'CUB 1F 化學品暫存籠', defectType: 'CHEMICAL', description: '溶劑桶未張貼 GHS 危害標示且缺乏二次防溢盤', hazard: '化學品洩漏污染或人員誤觸灼傷', riskLevel: 'MEDIUM', contractorId: 'CTR-004', responsible: '周世豪', status: 'IN_PROGRESS' },
    { foundOffsetDays: -3, dueOffsetDays: -1, zoneId: 'ZONE-D', location: '南側人孔 MH-07', defectType: 'CONFINED_SPACE', description: '局限空間出入口未懸掛進入許可證及人員進出登記板', hazard: '無法掌握坑內受困人數', riskLevel: 'CRITICAL', contractorId: 'CTR-003', responsible: '林慶祥', status: 'PENDING_REVIEW', isolation: true },
    { foundOffsetDays: -3, dueOffsetDays: 2, zoneId: 'ZONE-A', location: 'FAB 3F 逃生走廊 A-01', defectType: 'HOUSEKEEPING', description: '風管材料堆置佔用緊急逃生通道及消防栓前空間', hazard: '妨礙緊急疏散與初期滅火', riskLevel: 'MEDIUM', contractorId: 'CTR-004', responsible: '周世豪', status: 'CLOSED', closedOffsetDays: -1 },
    { foundOffsetDays: -2, dueOffsetDays: 0, zoneId: 'ZONE-C', location: '屋頂排氣區 C-05', defectType: 'FALL_PROTECTION', description: '屋頂女兒牆臨邊母索鬆弛未保持張力', hazard: '高處作業安全帶墜落緩衝距離過長', riskLevel: 'HIGH', contractorId: 'CTR-002', responsible: '謝志銘', status: 'IN_PROGRESS', isolation: true },
    { foundOffsetDays: -2, dueOffsetDays: 1, zoneId: 'ZONE-B', location: 'CUB 2F 變電室外 B-14', defectType: 'ELECTRICAL_HAZARD', description: '臨時配電盤門未上鎖且缺少斷路器標示', hazard: '非電氣人員誤觸帶電部', riskLevel: 'HIGH', contractorId: 'CTR-001', responsible: '王建國', status: 'ASSIGNED' },
    { foundOffsetDays: -2, dueOffsetDays: 2, zoneId: 'ZONE-A', location: 'FAB 3F 夾層 A-18', defectType: 'HOT_WORK', description: '氬焊作業區旁滅火器壓力表指針位於紅色失效區', hazard: '起火時無法及時撲滅', riskLevel: 'HIGH', contractorId: 'CTR-004', responsible: '周世豪', status: 'CLOSED', closedOffsetDays: 0 },
    { foundOffsetDays: -1, dueOffsetDays: 1, zoneId: 'ZONE-C', location: '北側吊裝平台 CR-02', defectType: 'LIFTING_OPERATION', description: '鋼索吊帶局部磨損起毛邊仍置於現場待用', hazard: '重件吊掛過程吊帶斷裂', riskLevel: 'CRITICAL', contractorId: 'CTR-005', responsible: '張國榮', status: 'PENDING_REVIEW', isolation: true, suspended: true },
    { foundOffsetDays: -1, dueOffsetDays: 2, zoneId: 'ZONE-D', location: '外圍開挖區 D-128', defectType: 'FALL_PROTECTION', description: '開挖邊坡安全上下爬梯未高出地面 1 公尺且底部未固定', hazard: '上下坑槽失足滑落', riskLevel: 'MEDIUM', contractorId: 'CTR-003', responsible: '林慶祥', status: 'IN_PROGRESS' },
    { foundOffsetDays: -1, dueOffsetDays: 3, zoneId: 'ZONE-A', location: 'FAB 4F 系統架 A-11', defectType: 'SCAFFOLDING', description: '活動式施工架車輪未確實煞車固定即登高作業', hazard: '施工架滑移傾倒', riskLevel: 'HIGH', contractorId: 'CTR-006', responsible: '蘇明宏', status: 'ASSIGNED' },
    { foundOffsetDays: -1, dueOffsetDays: 0, zoneId: 'ZONE-C', location: 'FAB RF 東側 C-08', defectType: 'HOUSEKEEPING', description: '高處工作台零散螺栓與鐵片未收入工具桶', hazard: '強風吹落造成下方物體飛落傷害', riskLevel: 'LOW', contractorId: 'CTR-002', responsible: '謝志銘', status: 'CLOSED', closedOffsetDays: 0 },
    { foundOffsetDays: 0, dueOffsetDays: 1, zoneId: 'ZONE-B', location: 'CUB 2F 管架區 B-12', defectType: 'HOT_WORK', description: '氧氣乙炔鋼瓶推車未裝設防回火裝置', hazard: '氣體回火引發鋼瓶爆燃', riskLevel: 'CRITICAL', contractorId: 'CTR-001', responsible: '王建國', status: 'ASSIGNED', isolation: true, suspended: true },
    { foundOffsetDays: 0, dueOffsetDays: 2, zoneId: 'ZONE-A', location: 'FAB 3F 潔淨室入口', defectType: 'PPE', description: '研磨作業人員未配戴防護面罩僅戴一般眼鏡', hazard: '金屬碎屑飛濺傷及眼球', riskLevel: 'MEDIUM', contractorId: 'CTR-004', responsible: '周世豪', status: 'REPORTED' },
    { foundOffsetDays: 0, dueOffsetDays: 3, zoneId: 'ZONE-D', location: '西側道路管溝 D-135', defectType: 'EQUIPMENT', description: '抽水機電源線橫越車道未加設過路護線槽', hazard: '工程車輾壓破損導致漏電', riskLevel: 'MEDIUM', contractorId: 'CTR-003', responsible: '林慶祥', status: 'REPORTED' },
  ];

  const defects: SafetyDefect[] = defectSpecs.map((spec, idx) => {
    const id = `DEF-${String(idx + 1).padStart(3, '0')}`;
    const foundAt = offsetDaysIso(spec.foundOffsetDays, 10, 15 + (idx % 30));
    const improvements: SafetyDefect['improvements'] = [
      {
        id: `IMP-${idx}-1`,
        action: 'REPORT',
        fromStatus: 'REPORTED',
        toStatus: 'REPORTED',
        actorName: '林雅婷',
        actorRole: 'EHS_OFFICER',
        timestamp: foundAt,
        comment: `巡檢發現缺失：${spec.description}`,
      },
    ];

    if (spec.status !== 'REPORTED') {
      improvements.push({
        id: `IMP-${idx}-2`,
        action: 'ASSIGN',
        fromStatus: 'REPORTED',
        toStatus: 'ASSIGNED',
        actorName: '林雅婷',
        actorRole: 'EHS_OFFICER',
        timestamp: offsetDaysIso(spec.foundOffsetDays, 11, 0),
        comment: `已指派責任人 ${spec.responsible} 限期改善`,
      });
    }
    if (['IN_PROGRESS', 'PENDING_REVIEW', 'CLOSED'].includes(spec.status)) {
      improvements.push({
        id: `IMP-${idx}-3`,
        action: 'START_FIX',
        fromStatus: 'ASSIGNED',
        toStatus: 'IN_PROGRESS',
        actorName: spec.responsible,
        actorRole: 'CONTRACTOR',
        timestamp: offsetDaysIso(spec.foundOffsetDays, 14, 0),
        comment: '承攬商已派員進場進行缺失改善',
      });
    }
    if (['PENDING_REVIEW', 'CLOSED'].includes(spec.status)) {
      improvements.push({
        id: `IMP-${idx}-4`,
        action: 'SUBMIT_FIX',
        fromStatus: 'IN_PROGRESS',
        toStatus: 'PENDING_REVIEW',
        actorName: spec.responsible,
        actorRole: 'CONTRACTOR',
        timestamp: offsetDaysIso(spec.closedOffsetDays ?? 0, 9, 30),
        comment: '已完成現場補強改善並檢附改善說明，提請工安複查',
      });
    }
    if (spec.status === 'CLOSED') {
      improvements.push({
        id: `IMP-${idx}-5`,
        action: 'REVIEW_APPROVE',
        fromStatus: 'PENDING_REVIEW',
        toStatus: 'CLOSED',
        actorName: '林雅婷',
        actorRole: 'EHS_OFFICER',
        timestamp: offsetDaysIso(spec.closedOffsetDays ?? 0, 15, 0),
        comment: '現場複查確認改善符合安全規範，准予結案',
      });
    }

    return {
      id,
      siteId,
      defectNo: `DEF-2026-${String(idx + 1).padStart(3, '0')}`,
      foundDate: offsetDateOnly(spec.foundOffsetDays),
      foundBy: idx % 4 === 0 ? '陳志豪' : '林雅婷',
      zoneId: spec.zoneId,
      locationDetail: spec.location,
      defectType: spec.defectType,
      description: spec.description,
      beforePhotoIds: [],
      potentialHazard: spec.hazard,
      riskLevel: spec.riskLevel,
      immediateAction: spec.isolation
        ? '已立即拉設警示圍籬隔離危險區域並口頭告誡現場人員'
        : '已現場通知工班負責人即時修正',
      immediateIsolationApplied: Boolean(spec.isolation),
      affectedWorkSuspended: Boolean(spec.suspended),
      contractorId: spec.contractorId,
      responsiblePerson: spec.responsible,
      dueDate: offsetDateOnly(spec.dueOffsetDays),
      improvementDescription:
        spec.status === 'PENDING_REVIEW' || spec.status === 'CLOSED'
          ? '已依工安規範完成防護設施補強、替換不合格機具並進行工班再宣導。'
          : '',
      afterPhotoIds: [],
      reviewResult: spec.status === 'CLOSED' ? 'APPROVED' : 'PENDING',
      reviewComment: spec.status === 'CLOSED' ? '複查合格，結案存查。' : '',
      closedAt: spec.status === 'CLOSED' ? offsetDaysIso(spec.closedOffsetDays ?? 0, 15, 0) : null,
      inspectionId: idx < 5 ? `INS-${String(idx * 2 + 1).padStart(3, '0')}` : null,
      alertId: null,
      improvements,
      status: spec.status,
      createdAt: foundAt,
      createdBy: '林雅婷',
      updatedAt: improvements[improvements.length - 1].timestamp,
      updatedBy: improvements[improvements.length - 1].actorName,
    };
  });

  // 10 Simulated AI Safety Alerts (for Dashboard KPI & Phase 1C)
  const alertTypes: SafetyAlert['alertType'][] = [
    'NO_HELMET',
    'NO_VEST',
    'SUSPECTED_FALL_PPE',
    'LIFTING_ZONE_INTRUSION',
    'DANGER_ZONE_INTRUSION',
    'SMOKE_OR_FIRE',
  ];
  const alerts: SafetyAlert[] = Array.from({ length: 10 }, (_, i) => {
    const zone = zones[i % zones.length];
    const type = alertTypes[i % alertTypes.length];
    return {
      id: `ALT-${String(i + 1).padStart(3, '0')}`,
      siteId,
      alertNo: `AI-ALT-${String(i + 1).padStart(3, '0')}`,
      occurredAt: offsetDaysIso(i < 5 ? 0 : -1, 8 + (i % 8), (i * 11) % 60),
      cameraCode: `CAM-${zone.code}-0${(i % 3) + 1}`,
      zoneId: zone.id,
      alertType: type,
      confidence: Number((0.82 + (i % 15) * 0.01).toFixed(2)),
      snapshotLabel: `模擬攝影機畫面 ${zone.code}-0${(i % 3) + 1}`,
      riskLevel: type === 'SMOKE_OR_FIRE' || type === 'LIFTING_ZONE_INTRUSION' ? 'CRITICAL' : i % 2 === 0 ? 'HIGH' : 'MEDIUM',
      linkedDefectId: null,
      isSimulated: true,
      status: i < 4 ? 'NEW' : i < 7 ? 'ACKNOWLEDGED' : 'RESOLVED',
      createdAt: offsetDaysIso(i < 5 ? 0 : -1, 8 + (i % 8), 0),
      createdBy: 'AI 模擬辨識系統',
      updatedAt: offsetDaysIso(0, 9, 0),
      updatedBy: 'AI 模擬辨識系統',
    };
  });

  // 8 Simulated IoT Environmental Sensors
  const sensors: SensorDevice[] = [
    { id: 'SEN-01', siteId, deviceCode: 'IOT-Z-A-TEMP', name: 'Zone-A 潔淨室溫濕度計（模擬）', zoneId: 'ZONE-A', metricType: 'TEMPERATURE', unit: '°C', currentValue: 26.4, warningThreshold: 32, criticalThreshold: 36, thresholdDirection: 'ABOVE', isSimulated: true, status: 'ONLINE', createdAt: createdBase, createdBy: '系統初始化', updatedAt: offsetDaysIso(0, 9, 0), updatedBy: '系統初始化' },
    { id: 'SEN-02', siteId, deviceCode: 'IOT-Z-A-PM25', name: 'Zone-A 粉塵 PM2.5 感測器（模擬）', zoneId: 'ZONE-A', metricType: 'PM25', unit: 'µg/m³', currentValue: 28, warningThreshold: 55, criticalThreshold: 100, thresholdDirection: 'ABOVE', isSimulated: true, status: 'ONLINE', createdAt: createdBase, createdBy: '系統初始化', updatedAt: offsetDaysIso(0, 9, 0), updatedBy: '系統初始化' },
    { id: 'SEN-03', siteId, deviceCode: 'IOT-Z-B-NOISE', name: 'Zone-B 廠務棟噪音計（模擬）', zoneId: 'ZONE-B', metricType: 'NOISE', unit: 'dBA', currentValue: 86.2, warningThreshold: 85, criticalThreshold: 95, thresholdDirection: 'ABOVE', isSimulated: true, status: 'WARNING', createdAt: createdBase, createdBy: '系統初始化', updatedAt: offsetDaysIso(0, 9, 0), updatedBy: '系統初始化' },
    { id: 'SEN-04', siteId, deviceCode: 'IOT-Z-B-LEL', name: 'Zone-B 動火區可燃氣體感測器（模擬）', zoneId: 'ZONE-B', metricType: 'LEL', unit: '%LEL', currentValue: 2.1, warningThreshold: 10, criticalThreshold: 20, thresholdDirection: 'ABOVE', isSimulated: true, status: 'ONLINE', createdAt: createdBase, createdBy: '系統初始化', updatedAt: offsetDaysIso(0, 9, 0), updatedBy: '系統初始化' },
    { id: 'SEN-05', siteId, deviceCode: 'IOT-Z-C-HEAT', name: 'Zone-C 屋頂熱危害 WBGT 感測器（模擬）', zoneId: 'ZONE-C', metricType: 'HEAT_INDEX', unit: '°C', currentValue: 31.8, warningThreshold: 30, criticalThreshold: 33, thresholdDirection: 'ABOVE', isSimulated: true, status: 'WARNING', createdAt: createdBase, createdBy: '系統初始化', updatedAt: offsetDaysIso(0, 9, 0), updatedBy: '系統初始化' },
    { id: 'SEN-06', siteId, deviceCode: 'IOT-Z-D-O2', name: 'Zone-D 管溝氧氣濃度偵測器（模擬）', zoneId: 'ZONE-D', metricType: 'O2', unit: '%', currentValue: 20.6, warningThreshold: 19.5, criticalThreshold: 18.0, thresholdDirection: 'BELOW', isSimulated: true, status: 'ONLINE', createdAt: createdBase, createdBy: '系統初始化', updatedAt: offsetDaysIso(0, 9, 0), updatedBy: '系統初始化' },
    { id: 'SEN-07', siteId, deviceCode: 'IOT-Z-D-H2S', name: 'Zone-D 集水井硫化氫偵測器（模擬）', zoneId: 'ZONE-D', metricType: 'H2S', unit: 'ppm', currentValue: 1.2, warningThreshold: 5, criticalThreshold: 10, thresholdDirection: 'ABOVE', isSimulated: true, status: 'ONLINE', createdAt: createdBase, createdBy: '系統初始化', updatedAt: offsetDaysIso(0, 9, 0), updatedBy: '系統初始化' },
    { id: 'SEN-08', siteId, deviceCode: 'IOT-Z-D-CO', name: 'Zone-D 地下室一氧化碳感測器（模擬）', zoneId: 'ZONE-D', metricType: 'CO', unit: 'ppm', currentValue: 4.5, warningThreshold: 25, criticalThreshold: 50, thresholdDirection: 'ABOVE', isSimulated: true, status: 'ONLINE', createdAt: createdBase, createdBy: '系統初始化', updatedAt: offsetDaysIso(0, 9, 0), updatedBy: '系統初始化' },
  ];

  const sensorReadings: SensorReading[] = sensors.flatMap((sensor) =>
    Array.from({ length: 6 }, (_, h) => ({
      id: `RD-${sensor.id}-${h}`,
      sensorId: sensor.id,
      timestamp: offsetDaysIso(0, 6 + h, 0),
      value: Number((sensor.currentValue + (h - 3) * 0.4).toFixed(1)),
      isSimulated: true as const,
    }))
  );

  // 5 Safety Incidents (including Near Miss)
  const incidents: SafetyIncident[] = [
    {
      id: 'INC-001',
      siteId,
      incidentNo: 'INC-2026-001',
      incidentType: 'NEAR_MISS',
      occurredAt: offsetDaysIso(-5, 11, 20),
      zoneId: 'ZONE-C',
      locationDetail: '屋頂北側鋼構下方通道',
      contractorId: 'CTR-002',
      summary: '虛驚事件 (Near Miss)：屋頂作業一枚 M16 螺栓滑落至一樓警戒區內，未造成人員受傷。',
      initialResponse: '立即暫停該區高空作業並全面檢視工具防墜繩與踢腳板。',
      responsiblePerson: '謝志銘',
      investigationAndActions: '增設接料網並強制手工具與零件放入防墜工具袋。',
      severity: 'HIGH',
      status: 'CLOSED',
      createdAt: offsetDaysIso(-5, 11, 30),
      createdBy: '林雅婷',
      updatedAt: offsetDaysIso(-3, 15, 0),
      updatedBy: '林雅婷',
    },
    {
      id: 'INC-002',
      siteId,
      incidentNo: 'INC-2026-002',
      incidentType: 'INJURY',
      occurredAt: offsetDaysIso(-4, 15, 10),
      zoneId: 'ZONE-A',
      locationDetail: 'FAB 3F 風管組裝區',
      contractorId: 'CTR-004',
      summary: '作業人員搬運鍍鋅風管時未戴防割手套，右手掌輕微割傷。',
      initialResponse: '醫護室清潔消毒包紮，經評估無需住院。',
      responsiblePerson: '周世豪',
      investigationAndActions: '全面配發 A4 等級防割手套並於 TBM 宣導。',
      severity: 'MEDIUM',
      status: 'CLOSED',
      createdAt: offsetDaysIso(-4, 15, 25),
      createdBy: '林雅婷',
      updatedAt: offsetDaysIso(-2, 10, 0),
      updatedBy: '林雅婷',
    },
    {
      id: 'INC-003',
      siteId,
      incidentNo: 'INC-2026-003',
      incidentType: 'FIRE',
      occurredAt: offsetDaysIso(-2, 14, 40),
      zoneId: 'ZONE-B',
      locationDetail: 'CUB 2F 管道間焊接處',
      contractorId: 'CTR-001',
      summary: '焊接火星濺落引燃保溫棉碎料冒煙，監火員於 20 秒內以滅火器撲滅。',
      initialResponse: '立即撲滅並冷卻降溫，檢查鄰近管線無損壞。',
      responsiblePerson: '王建國',
      investigationAndActions: '檢討防火毯覆蓋範圍與動火前 10 公尺可燃物清理檢核。',
      severity: 'HIGH',
      status: 'INVESTIGATING',
      createdAt: offsetDaysIso(-2, 14, 50),
      createdBy: '林雅婷',
      updatedAt: offsetDaysIso(-1, 9, 0),
      updatedBy: '林雅婷',
    },
    {
      id: 'INC-004',
      siteId,
      incidentNo: 'INC-2026-004',
      incidentType: 'NEAR_MISS',
      occurredAt: offsetDaysIso(-1, 9, 15),
      zoneId: 'ZONE-D',
      locationDetail: '西側開挖溝渠 D-118',
      contractorId: 'CTR-003',
      summary: '虛驚事件：怪手迴轉時逼近臨時圍籬，指揮員即時鳴哨制止。',
      initialResponse: '重新拉設迴轉半徑擴大警戒線並加強哨音指揮。',
      responsiblePerson: '林慶祥',
      investigationAndActions: '安排機械指揮專責人員培訓。',
      severity: 'MEDIUM',
      status: 'INVESTIGATING',
      createdAt: offsetDaysIso(-1, 9, 30),
      createdBy: '林雅婷',
      updatedAt: offsetDaysIso(-1, 11, 0),
      updatedBy: '林雅婷',
    },
    {
      id: 'INC-005',
      siteId,
      incidentNo: 'INC-2026-005',
      incidentType: 'CHEMICAL_SPILL',
      occurredAt: offsetDaysIso(0, 8, 50),
      zoneId: 'ZONE-B',
      locationDetail: 'CUB 1F 化學品暫存區',
      contractorId: 'CTR-004',
      summary: '5 公升清洗溶劑桶搬運傾倒微量滲漏，已使用吸液棉圍堵清除。',
      initialResponse: '現場通風並以吸液棉吸附收集至事業廢棄物桶。',
      responsiblePerson: '周世豪',
      investigationAndActions: '調查中：全面盤點各承攬商防溢盤配置。',
      severity: 'MEDIUM',
      status: 'REPORTED',
      createdAt: offsetDaysIso(0, 9, 0),
      createdBy: '林雅婷',
      updatedAt: offsetDaysIso(0, 9, 10),
      updatedBy: '林雅婷',
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'LOG-001',
      timestamp: offsetDaysIso(0, 7, 45),
      actorName: '林雅婷',
      actorRole: 'EHS_OFFICER',
      module: 'PTW',
      action: 'APPROVE',
      entityType: 'WorkPermit',
      entityId: 'PTW-001',
      summary: '核准高風險作業許可 PTW-2026-001（CUB 棟 2F 冰水幹管法蘭電焊作業）',
    },
    {
      id: 'LOG-002',
      timestamp: offsetDaysIso(0, 8, 20),
      actorName: '林雅婷',
      actorRole: 'EHS_OFFICER',
      module: 'PTW',
      action: 'RETURN',
      entityType: 'WorkPermit',
      entityId: 'PTW-014',
      summary: '退回補件 PTW-2026-014：缺少單線圖斷電點位編號',
    },
    {
      id: 'LOG-003',
      timestamp: offsetDaysIso(0, 10, 40),
      actorName: '林雅婷',
      actorRole: 'EHS_OFFICER',
      module: 'PTW',
      action: 'SUSPEND',
      entityType: 'WorkPermit',
      entityId: 'PTW-012',
      summary: '因屋頂強風達停工標準，暫停作業許可 PTW-2026-012',
    },
    {
      id: 'LOG-004',
      timestamp: offsetDaysIso(0, 11, 0),
      actorName: '林雅婷',
      actorRole: 'EHS_OFFICER',
      module: 'DEFECT',
      action: 'ASSIGN',
      entityType: 'SafetyDefect',
      entityId: 'DEF-018',
      summary: '指派高風險缺失 DEF-2026-018（氧乙炔未裝防回火裝置）予宏泰機電立即改善',
    },
  ];

  const day2 = buildDay2SeedCollections(siteId, workers, certificates);

  return {
    schemaVersion: SEED_SCHEMA_VERSION,
    sites,
    zones,
    contractors,
    workers,
    certificates: day2.enrichedCerts,
    trainings,
    qualificationRules: JSON.parse(JSON.stringify(DEFAULT_QUALIFICATION_RULES)),
    checklistTemplates: JSON.parse(JSON.stringify(DEFAULT_CHECKLIST_TEMPLATES)),
    workTypes: day2.workTypes,
    workRoles: day2.workRoles,
    trainingCourses: day2.trainingCourses,
    trainingEnrollments: day2.trainingEnrollments,
    trainingAttendances: day2.trainingAttendances,
    trainingAssessments: day2.trainingAssessments,
    skillCertifications: day2.skillCertifications,
    staffingRatioRules: day2.staffingRatioRules,
    safetyStaffAssignments: day2.safetyStaffAssignments,
    accessRules: day2.accessRules,
    accessCards: day2.accessCards,
    accessCardApplications: day2.accessCardApplications,
    dailyWorkPlans: day2.dailyWorkPlans,
    nightWorkApplications: day2.nightWorkApplications,
    informationProtectionRules: day2.informationProtectionRules,
    attachmentAuthorizations: day2.attachmentAuthorizations,
    violationRecords: day2.violationRecords,
    hazardNotifications,
    toolboxMeetings,
    coordinationMeetings,
    permits,
    inspections,
    defects,
    alerts,
    sensors,
    sensorReadings,
    incidents,
    rollCalls: [],
    riskAssessments: [],
    auditLogs,
  };
}
