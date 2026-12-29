import type { SafeSiteDatabase } from '@/types';
import type { RegionCode } from '@/types/auth';
import { createSeedDatabase } from './seedData';

interface RegionalProfile {
  siteId: string;
  siteCode: string;
  siteName: string;
  siteLocation: string;
  projectManager: string;
  ehsLead: string;
  zones: Array<{
    oldId: string;
    newId: string;
    code: string;
    name: string;
    building: string;
    floorOrArea: string;
    supervisor: string;
  }>;
  contractors: Array<{
    oldId: string;
    newId: string;
    code: string;
    companyName: string;
    taxId: string;
    ownerName: string;
    safetyContactName: string;
    workScope: string;
  }>;
  workerPrefix: string;
  workerNames: string[];
  permitPrefix: string;
  permitTitles: string[];
  defectPrefix: string;
  defectDescriptions: string[];
  trimWorkersTo?: number;
  trimPermitsTo?: number;
  trimDefectsTo?: number;
}

const REGIONAL_PROFILES: Record<Exclude<RegionCode, 'NORTH'>, RegionalProfile> = {
  CENTRAL: {
    siteId: 'SITE-CENTRAL-FAB2',
    siteCode: 'FAB-C2-2026',
    siteName: '台中精密封測與廠務擴建工程 (Fab-C2)',
    siteLocation: '中部科學園區后里基地 C3 區',
    projectManager: '蔡明憲',
    ehsLead: '張博堯',
    zones: [
      {
        oldId: 'ZONE-A',
        newId: 'ZONE-C1',
        code: 'Z-C1',
        name: 'Zone-C1 封裝無塵廠房',
        building: '封測主棟',
        floorOrArea: '2F–3F 無塵封裝區',
        supervisor: '劉承翰',
      },
      {
        oldId: 'ZONE-B',
        newId: 'ZONE-C2',
        code: 'Z-C2',
        name: 'Zone-C2 冰水機房與特氣站',
        building: 'CUB 動力站',
        floorOrArea: '1F 冰水主機與特氣鋼瓶間',
        supervisor: '林宗憲',
      },
      {
        oldId: 'ZONE-C',
        newId: 'ZONE-C3',
        code: 'Z-C3',
        name: 'Zone-C3 戶外管橋吊裝區',
        building: '東側管橋',
        floorOrArea: '戶外高架管線走廊',
        supervisor: '周冠宇',
      },
    ],
    contractors: [
      {
        oldId: 'CTR-001',
        newId: 'CTR-C01',
        code: 'C-CTR-01',
        companyName: '中科精密機電有限公司',
        taxId: '54218801',
        ownerName: '王文達',
        safetyContactName: '吳佳樺',
        workScope: '冰水主幹管、無塵室機電與臨時配電工程',
      },
      {
        oldId: 'CTR-002',
        newId: 'CTR-C02',
        code: 'C-CTR-02',
        companyName: '龍井工業配管股份有限公司',
        taxId: '54218802',
        ownerName: '賴建德',
        safetyContactName: '曾柏鈞',
        workScope: '特氣管線焊接、氮氣吹驅與氣密測試',
      },
      {
        oldId: 'CTR-003',
        newId: 'CTR-C03',
        code: 'C-CTR-03',
        companyName: '大雅無塵室工程股份有限公司',
        taxId: '54218803',
        ownerName: '游志明',
        safetyContactName: '何佩珊',
        workScope: '高空工作車天花板濾網與隔間板安裝',
      },
      {
        oldId: 'CTR-004',
        newId: 'CTR-C04',
        code: 'C-CTR-04',
        companyName: '豐原重工吊裝工程有限公司',
        taxId: '54218804',
        ownerName: '施俊傑',
        safetyContactName: '陳韋廷',
        workScope: '40 噸移動式起重機與管橋鋼構吊裝',
      },
    ],
    workerPrefix: 'CW',
    workerNames: [
      '廖家豪',
      '林聖傑',
      '張育誠',
      '陳俊宇',
      '蔡佳穎',
      '黃柏翰',
      '吳承澤',
      '許智凱',
      '楊宗穎',
      '鄭博文',
      '謝明宏',
      '郭庭瑋',
    ],
    permitPrefix: 'PTW-C',
    permitTitles: [
      'Zone-C3 戶外管橋 40 噸移動式起重機吊掛作業',
      'Zone-C2 特氣鋼瓶站氮氣吹驅與氣體偵測作業',
      'Zone-C1 封裝廠房 6 公尺高空工作車濾網安裝',
      'Zone-C2 冰水機房主配電盤接線斷電作業',
      'Zone-C1 無塵室夾層管架電焊動火作業',
    ],
    defectPrefix: 'DEF-C',
    defectDescriptions: [
      'Zone-C3 吊車支撐腳座墊板偏位且管制區圍籬出現缺口',
      'Zone-C2 特氣站吹驅作業未持續紀錄氧氣濃度數值',
      'Zone-C1 高空工作車下方未指派地面監視與交管人員',
      'Zone-C2 臨時分電箱未加裝防雨蓋且電源線橫越通道',
    ],
    trimWorkersTo: 12,
    trimPermitsTo: 5,
    trimDefectsTo: 4,
  },
  SOUTH: {
    siteId: 'SITE-SOUTH-FAB3',
    siteCode: 'FAB-S3-2026',
    siteName: '台南先進微影廠房統包工程 (Fab-S3)',
    siteLocation: '南部科學園區特定區南側 S1 區',
    projectManager: '郭建宏',
    ehsLead: '許家豪',
    zones: [
      {
        oldId: 'ZONE-A',
        newId: 'ZONE-S1',
        code: 'Z-S1',
        name: 'Zone-S1 EUV 微影主棟',
        building: '微影主棟',
        floorOrArea: '1F–3F 高架防振潔淨室',
        supervisor: '顏志遠',
      },
      {
        oldId: 'ZONE-B',
        newId: 'ZONE-S2',
        code: 'Z-S2',
        name: 'Zone-S2 廢水與純水系統棟',
        building: 'WWT / UPW 棟',
        floorOrArea: '地下儲槽與酸鹼中和區',
        supervisor: '洪政宏',
      },
      {
        oldId: 'ZONE-C',
        newId: 'ZONE-S3',
        code: 'Z-S3',
        name: 'Zone-S3 深開挖暨地下室基礎區',
        building: '南側基地',
        floorOrArea: 'GL -8m 連續壁支撐區',
        supervisor: '柯明宗',
      },
    ],
    contractors: [
      {
        oldId: 'CTR-001',
        newId: 'CTR-S01',
        code: 'S-CTR-01',
        companyName: '安平基礎開挖工程股份有限公司',
        taxId: '68912201',
        ownerName: '蘇正忠',
        safetyContactName: '方怡君',
        workScope: '8 公尺深開挖、擋土斜撐架設與水位監測',
      },
      {
        oldId: 'CTR-002',
        newId: 'CTR-S02',
        code: 'S-CTR-02',
        companyName: '善化電機工程股份有限公司',
        taxId: '68912202',
        ownerName: '戴國榮',
        safetyContactName: '盧俊男',
        workScope: '22.8kV 高壓受電室匯流排安裝與 LOTO 測試',
      },
      {
        oldId: 'CTR-003',
        newId: 'CTR-S03',
        code: 'S-CTR-03',
        companyName: '永康特氣管路股份有限公司',
        taxId: '68912203',
        ownerName: '丁啟明',
        safetyContactName: '邱筱涵',
        workScope: '酸鹼中和槽局限空間防腐塗裝與管路接續',
      },
      {
        oldId: 'CTR-004',
        newId: 'CTR-S04',
        code: 'S-CTR-04',
        companyName: '南科營造統包股份有限公司',
        taxId: '68912204',
        ownerName: '沈嘉宏',
        safetyContactName: '杜冠霖',
        workScope: '微影主棟鋼構組裝、施工架搭設與高溫防熱管理',
      },
    ],
    workerPrefix: 'SW',
    workerNames: [
      '莊智翔',
      '邱建文',
      '盧信宏',
      '柯柏安',
      '蘇鈺婷',
      '方偉傑',
      '顏政憲',
      '洪家偉',
      '戴志誠',
      '沈秉翰',
      '杜明修',
      '丁育翔',
      '葉冠廷',
      '薛文凱',
    ],
    permitPrefix: 'PTW-S',
    permitTitles: [
      'Zone-S3 地下室 8 公尺深開挖擋土支撐架設作業',
      'Zone-S1 高壓受電室 22.8kV 匯流排斷電上鎖作業',
      'Zone-S2 酸鹼中和槽內部局限空間塗裝與強制通風',
      'Zone-S1 EUV 主棟屋頂防墜鋼構吊掛組裝作業',
      'Zone-S3 連續壁周邊開口護欄修繕與高處電焊',
      'Zone-S2 純水系統管架高處施工架組配作業',
    ],
    defectPrefix: 'DEF-S',
    defectDescriptions: [
      'Zone-S3 深開挖東側邊緣護欄鬆動且未保持 2 公尺淨空堆料距離',
      'Zone-S2 酸鹼中和槽入槽前氣體偵測紀錄缺少硫化氫數值',
      'Zone-S1 受電室配電盤上鎖掛牌未標示作業人員姓名與聯絡方式',
      'Zone-S1 戶外鋼構區高溫熱指數達警戒值，補水遮陽棚尚未啟用',
      'Zone-S2 施工架踏板間隙超過 3 公分且缺少腳趾板防護',
    ],
    trimWorkersTo: 14,
    trimPermitsTo: 6,
    trimDefectsTo: 5,
  },
};

/**
 * Generates genuinely distinct regional business datasets for NORTH, CENTRAL, and SOUTH
 * while keeping NORTH 100% identical to createSeedDatabase() so existing tests never regress.
 */
export function createSeedDatabaseForRegion(regionId: RegionCode): SafeSiteDatabase {
  const base = createSeedDatabase();
  if (regionId === 'NORTH') return base;

  const profile = REGIONAL_PROFILES[regionId];
  const zoneIdMap = new Map(profile.zones.map((z) => [z.oldId, z.newId]));
  const contractorIdMap = new Map(profile.contractors.map((c) => [c.oldId, c.newId]));

  // Remap Site
  base.sites = base.sites.map((s) => ({
    ...s,
    id: profile.siteId,
    code: profile.siteCode,
    name: profile.siteName,
    location: profile.siteLocation,
    projectManager: profile.projectManager,
    ehsLead: profile.ehsLead,
  }));

  // Remap Zones
  base.zones = base.zones.map((z, idx) => {
    const pz = profile.zones[idx] ?? profile.zones[0];
    return {
      ...z,
      id: pz.newId,
      siteId: profile.siteId,
      code: pz.code,
      name: pz.name,
      building: pz.building,
      floorOrArea: pz.floorOrArea,
      zoneSupervisor: pz.supervisor,
    };
  });

  // Remap Contractors
  base.contractors = base.contractors.slice(0, profile.contractors.length).map((c, idx) => {
    const pc = profile.contractors[idx];
    return {
      ...c,
      id: pc.newId,
      code: pc.code,
      companyName: pc.companyName,
      taxId: pc.taxId,
      parentContractorId: c.parentContractorId ? contractorIdMap.get(c.parentContractorId) ?? null : null,
      ownerName: pc.ownerName,
      safetyContactName: pc.safetyContactName,
      workScope: pc.workScope,
      zoneIds: c.zoneIds.map((zid) => zoneIdMap.get(zid) ?? profile.zones[0].newId),
    };
  });

  const validContractorIds = new Set(base.contractors.map((c) => c.id));
  const fallbackContractorId = base.contractors[0].id;
  const fallbackZoneId = base.zones[0].id;

  // Remap Workers
  const trimmedWorkers = profile.trimWorkersTo
    ? base.workers.slice(0, profile.trimWorkersTo)
    : base.workers;
  const workerIdMap = new Map<string, string>();
  base.workers = trimmedWorkers.map((w, idx) => {
    const newId = `${profile.workerPrefix}-${String(idx + 1).padStart(3, '0')}`;
    workerIdMap.set(w.id, newId);
    const mappedCtr = contractorIdMap.get(w.contractorId) ?? fallbackContractorId;
    return {
      ...w,
      id: newId,
      workerNo: `${profile.workerPrefix}-${String(2001 + idx)}`,
      name: profile.workerNames[idx % profile.workerNames.length],
      contractorId: validContractorIds.has(mappedCtr) ? mappedCtr : fallbackContractorId,
      zoneId: zoneIdMap.get(w.zoneId) ?? fallbackZoneId,
    };
  });

  const mapWid = (oldId: string) => workerIdMap.get(oldId) ?? base.workers[0].id;
  const mapCid = (oldId: string) => {
    const m = contractorIdMap.get(oldId);
    return m && validContractorIds.has(m) ? m : fallbackContractorId;
  };
  const mapZid = (oldId: string) => zoneIdMap.get(oldId) ?? fallbackZoneId;

  // Remap Certificates, Trainings & Day 2 Collections
  base.certificates = base.certificates
    .filter((c) => workerIdMap.has(c.workerId))
    .map((c, idx) => ({ ...c, id: `${regionId}-CERT-${idx + 1}`, workerId: mapWid(c.workerId) }));
  base.trainings = base.trainings
    .filter((t) => workerIdMap.has(t.workerId))
    .map((t, idx) => ({ ...t, id: `${regionId}-TRN-${idx + 1}`, workerId: mapWid(t.workerId) }));
  base.trainingEnrollments = base.trainingEnrollments
    .filter((e) => workerIdMap.has(e.workerId))
    .map((e, idx) => ({
      ...e,
      id: `${regionId}-ENR-${idx + 1}`,
      workerId: mapWid(e.workerId),
    }));
  base.skillCertifications = base.skillCertifications
    .filter((sc) => workerIdMap.has(sc.workerId))
    .map((sc, idx) => ({
      ...sc,
      id: `${regionId}-SC-${idx + 1}`,
      workerId: mapWid(sc.workerId),
    }));
  base.safetyStaffAssignments = base.safetyStaffAssignments.map((a, idx) => ({
    ...a,
    id: `${regionId}-SSA-${idx + 1}`,
    siteId: profile.siteId,
    zoneId: mapZid(a.zoneId),
    contractorId: a.contractorId ? mapCid(a.contractorId) : null,
    personName:
      a.tier === 'TIER_2'
        ? profile.ehsLead
        : a.tier === 'TIER_3'
          ? profile.projectManager
          : profile.workerNames[idx % profile.workerNames.length],
  }));
  base.accessCards = base.accessCards
    .filter((ac) => workerIdMap.has(ac.workerId))
    .map((ac, idx) => ({
      ...ac,
      id: `${regionId}-AC-${idx + 1}`,
      workerId: mapWid(ac.workerId),
      allowedZoneIds: ac.allowedZoneIds.map(mapZid),
    }));
  base.staffingRatioRules = base.staffingRatioRules.map((r) => ({
    ...r,
    zoneId: r.zoneId === 'ALL' ? 'ALL' : mapZid(r.zoneId),
  }));

  // Remap Permits
  const trimmedPermits = profile.trimPermitsTo
    ? base.permits.slice(0, profile.trimPermitsTo)
    : base.permits;
  base.permits = trimmedPermits.map((p, idx) => ({
    ...p,
    id: `${profile.permitPrefix}-${String(idx + 1).padStart(3, '0')}`,
    siteId: profile.siteId,
    permitNo: `${profile.permitPrefix}-202612-${String(idx + 1).padStart(3, '0')}`,
    title: profile.permitTitles[idx % profile.permitTitles.length],
    contractorId: mapCid(p.contractorId),
    zoneId: mapZid(p.zoneId),
    supervisorName: profile.workerNames[idx % profile.workerNames.length],
    workerIds: p.workerIds.map(mapWid),
    locationDetail: `${base.zones[idx % base.zones.length].name} 現場作業區`,
  }));

  // Remap Inspections & Defects
  base.inspections = base.inspections.slice(0, 4).map((ins, idx) => ({
    ...ins,
    id: `${regionId}-INS-${idx + 1}`,
    zoneId: mapZid(ins.zoneId),
    inspectorName: profile.ehsLead,
  }));

  const trimmedDefects = profile.trimDefectsTo
    ? base.defects.slice(0, profile.trimDefectsTo)
    : base.defects;
  base.defects = trimmedDefects.map((d, idx) => ({
    ...d,
    id: `${profile.defectPrefix}-${String(idx + 1).padStart(3, '0')}`,
    defectNo: `${profile.defectPrefix}-2026-${String(idx + 1).padStart(3, '0')}`,
    zoneId: mapZid(d.zoneId),
    contractorId: mapCid(d.contractorId),
    description: profile.defectDescriptions[idx % profile.defectDescriptions.length],
    foundBy: profile.ehsLead,
  }));

  // Remap Notifications, TBM & Meetings
  base.hazardNotifications = base.hazardNotifications.map((h, idx) => ({
    ...h,
    id: `${regionId}-HN-${idx + 1}`,
    contractorId: mapCid(h.contractorId),
    zoneId: mapZid(h.zoneId),
  }));
  base.toolboxMeetings = base.toolboxMeetings.map((t, idx) => ({
    ...t,
    id: `${regionId}-TBM-${idx + 1}`,
    contractorId: mapCid(t.contractorId),
    zoneId: mapZid(t.zoneId),
    attendeeWorkerIds: t.attendeeWorkerIds.map(mapWid),
  }));
  base.coordinationMeetings = base.coordinationMeetings.map((m, idx) => ({
    ...m,
    id: `${regionId}-CM-${idx + 1}`,
    siteId: profile.siteId,
    participatingContractorIds: m.participatingContractorIds.map(mapCid),
  }));

  base.auditLogs = [
    {
      id: `${regionId}-AUD-INIT`,
      timestamp: new Date().toISOString(),
      actorName: profile.ehsLead,
      actorRole: 'TIER2_SAFETY_MANAGER',
      module: 'SYSTEM',
      action: 'REGION_WORKSPACE_READY',
      entityType: 'SITE',
      entityId: profile.siteId,
      summary: `初始化${regionId === 'CENTRAL' ? '中區' : '南區'}示範工地資料（${profile.siteName}）`,
    },
  ];

  return base;
}
