/**
 * SafeSite Day 7 — Structured AI Query Intent Analyzer & Site-Vernacular Synonym Dictionary
 *
 * Parses what the field safety officer ACTUALLY wants to know BEFORE retrieval:
 * - workType (作業類型)
 * - topic (查詢主題)
 * - targetObject (查詢對象或設備部件)
 * - queryPurpose (查詢目的)
 * - numericRequirement (數值及單位需求)
 * - applicableConditions (適用條件)
 *
 * Example:
 *   「安全母索的立柱間隔多少至少一支？」
 *   -> topic: 安全母索
 *   -> targetObject: 立柱（對應法規用語：錨錠點／母索錨錠點）
 *   -> queryPurpose: 設置間距
 *   -> numericRequirement: { required: true, dimension: 'spacing', expectedUnits: ['公尺'] }
 */

export type NumericDimension =
  | 'spacing'
  | 'height'
  | 'width'
  | 'gap'
  | 'thickness'
  | 'angle'
  | 'strength'
  | 'voltage'
  | 'current'
  | 'concentration'
  | 'hours'
  | 'retention'
  | 'distance'
  | 'ratio'
  | 'count'
  | 'general';

export interface NumericRequirementSpec {
  required: boolean;
  dimension: NumericDimension | null;
  dimensionLabel: string | null;
  expectedUnits: string[];
}

export interface Day7IntentAnalysis {
  workType: string;
  topic: string;
  targetObject: string | null;
  targetObjectSynonyms: string[];
  queryPurpose: string;
  purposeSynonyms: string[];
  numericRequirement: NumericRequirementSpec;
  applicableConditions: string[];
  expandedSynonyms: Array<{ from: string; to: string }>;
  /**
   * High-precision secondary search terms used when Pass 1 retrieval lacks direct object+purpose match.
   */
  reformulatedTerms: string[];
}

/**
 * Curated Taiwan construction-site vernacular <-> official MOJ legal terminology synonyms.
 * Used strictly for retrieval expansion & reranking (never fabricates legal conclusions).
 */
export const SITE_SYNONYM_MAP: ReadonlyArray<{
  colloquial: string;
  official: string[];
  category: string;
}> = [
  // 安全母索及墜落防護
  { colloquial: '立柱', official: ['錨錠點', '母索錨錠點', '立柱', '杆柱', '支柱'], category: '對象' },
  { colloquial: '母索柱', official: ['安全母索', '錨錠點', '母索錨錠點'], category: '對象' },
  { colloquial: '支柱', official: ['支柱', '立柱', '錨錠點', '杆柱'], category: '對象' },
  { colloquial: '母索', official: ['安全母索', '水平安全母索', '垂直安全母索'], category: '主題' },
  { colloquial: '生命線', official: ['安全母索', '水平安全母索'], category: '主題' },
  { colloquial: '防墜繩', official: ['安全母索', '安全帶', '捲揚式防墜器'], category: '主題' },
  { colloquial: '安全帶', official: ['安全帶', '全身背負式安全帶', '背負式安全帶'], category: '對象' },
  { colloquial: '背負式', official: ['全身背負式安全帶', 'CNS14253-1'], category: '對象' },
  { colloquial: '錨定', official: ['錨錠', '錨錠點'], category: '對象' },
  { colloquial: '固定點', official: ['錨錠', '錨錠點', '母索錨錠點'], category: '對象' },
  // 施工架與工作臺
  { colloquial: '鷹架', official: ['施工架', '鋼管施工架'], category: '主題' },
  { colloquial: '腳手架', official: ['施工架', '工作臺'], category: '主題' },
  { colloquial: '鐵架', official: ['施工架', '鋼管施工架'], category: '主題' },
  { colloquial: '跳板', official: ['踏板', '活動式踏板', '工作臺'], category: '對象' },
  { colloquial: '壁連座', official: ['壁連座', '繫牆桿', '與構造物妥實連接'], category: '對象' },
  { colloquial: '拉牆桿', official: ['繫牆桿', '壁連座', '連接'], category: '對象' },
  { colloquial: '踢腳板', official: ['腳趾板'], category: '對象' },
  { colloquial: '扶手', official: ['上欄杆', '護欄', '扶手'], category: '對象' },
  // 開口防護
  { colloquial: '洞口', official: ['開口', '開口部分', '護蓋'], category: '對象' },
  { colloquial: '樓板洞', official: ['開口部分', '護蓋', '護欄'], category: '對象' },
  { colloquial: '蓋板', official: ['護蓋', '覆蓋板'], category: '對象' },
  { colloquial: '格柵', official: ['柵狀構造', '柵條'], category: '對象' },
  // 吊掛作業
  { colloquial: '吊車', official: ['起重機', '移動式起重機', '起重機具'], category: '主題' },
  { colloquial: '天車', official: ['固定式起重機', '起重機具'], category: '主題' },
  { colloquial: '塔吊', official: ['塔式起重機', '起重機具'], category: '主題' },
  { colloquial: '防滑舌片', official: ['防止吊舉中所吊物體脫落之裝置', '吊鉤', '吊具'], category: '對象' },
  { colloquial: '防脫落裝置', official: ['防止吊舉中所吊物體脫落之裝置', '吊鉤'], category: '對象' },
  { colloquial: '過捲', official: ['過捲預防裝置', '直動式過捲預防裝置'], category: '對象' },
  { colloquial: '吊索', official: ['鋼索', '吊鏈', '纖維索', '吊掛用具'], category: '對象' },
  { colloquial: '吊帶', official: ['纖維索', '吊掛用具'], category: '對象' },
  { colloquial: '吊耳', official: ['吊耳', '吊掛物'], category: '對象' },
  { colloquial: '捲揚機', official: ['捲揚機', '吊運物料'], category: '對象' },
  // 局限空間
  { colloquial: '密閉空間', official: ['局限空間', '缺氧'], category: '主題' },
  { colloquial: '人孔', official: ['局限空間', '缺氧', '槽桶'], category: '主題' },
  { colloquial: '儲槽', official: ['局限空間', '槽桶', '缺氧'], category: '主題' },
  { colloquial: '測氧', official: ['氧氣', '測定儀器', '連續確認'], category: '目的' },
  { colloquial: '送風', official: ['通風換氣設備', '通風換氣'], category: '目的' },
  { colloquial: '入槽許可', official: ['進入許可', '局限空間'], category: '目的' },
  // 臨時用電
  { colloquial: '臨時電', official: ['臨時用電', '臨時用電設備', '漏電斷路器'], category: '主題' },
  { colloquial: '分電箱', official: ['臨時用電設備', '漏電斷路器', '帶電部分'], category: '對象' },
  { colloquial: '配電盤', official: ['臨時用電設備', '漏電斷路器', '護圍'], category: '對象' },
  { colloquial: 'ELCB', official: ['漏電斷路器', '防止感電用漏電斷路器'], category: '對象' },
  { colloquial: 'NFB', official: ['漏電斷路器', '開關'], category: '對象' },
  { colloquial: '電焊', official: ['交流電焊機', '自動電擊防止裝置'], category: '對象' },
  { colloquial: '感電', official: ['感電', '漏電斷路器', '絕緣用防護裝備'], category: '目的' },
  { colloquial: '停電上鎖', official: ['開路', '上鎖', '禁止送電', '檢電器具'], category: '目的' },
  // 通用量測口語
  { colloquial: '間隔', official: ['間距', '最大間距', '相鄰間距', '距離'], category: '目的' },
  { colloquial: '距離', official: ['距離', '間距', '淨距', '接近界限距離'], category: '目的' },
  { colloquial: '縫隙', official: ['縫隙', '間隙', '開口距離', '柵條間隔'], category: '目的' },
  { colloquial: '多久檢查', official: ['定期實施檢查', '每年', '每月', '自動檢查'], category: '目的' },
  { colloquial: '保存多久', official: ['保存', '留存紀錄', '三年'], category: '目的' },
  { colloquial: '幾個人', official: ['一條安全帶', '一名勞工', '二人共用', '條數'], category: '目的' },
];

interface PatternRule<T> {
  pattern: RegExp;
  value: T;
  synonyms?: string[];
}

const TOPIC_RULES: Array<PatternRule<{ topic: string; workType: string }>> = [
  {
    pattern: /安全母索|母索|生命線|錨錠點/,
    value: { topic: '安全母索及墜落防護', workType: '高處防墜與安全母索作業' },
  },
  {
    pattern: /吊掛|吊運|起重機|吊車|天車|塔吊|吊鉤|防滑舌片|過捲|吊鏈|吊索|吊耳|捲揚機|鋼索.*截斷|纖維索/,
    value: { topic: '吊掛作業', workType: '起重機具與吊掛作業' },
  },
  {
    pattern: /局限空間|密閉空間|缺氧|氧氣.*濃度|通風換氣|進入許可|入槽|槽桶/,
    value: { topic: '局限空間', workType: '局限空間與缺氧危險作業' },
  },
  {
    pattern: /臨時用電|臨時電|漏電斷路器|ELCB|感電|交流電焊機|自動電擊防止|高壓電路|特高壓|活線|電氣|配電盤|分電箱|檢電|停電.*上鎖/,
    value: { topic: '臨時用電', workType: '施工臨時用電與電氣作業' },
  },
  {
    pattern: /開口|洞口|護蓋|蓋板|柵狀|柵條|護欄|上欄杆|中欄杆|腳趾板|踢腳板/,
    value: { topic: '開口防護', workType: '開口與邊緣防墜作業' },
  },
  {
    pattern: /施工架|鷹架|腳手架|施工構臺|構臺|工作臺|工作台|踏板|壁連座|繫牆|單管|框式|原木施工架|圓竹/,
    value: { topic: '施工架及工作臺', workType: '施工架搭設與高架作業' },
  },
  {
    pattern: /高處作業|高處|墜落|安全帶|全身背負式|安全網|屋頂|易踏穿|合梯|移動梯|固定梯|上下設備|通道|階梯/,
    value: { topic: '高處作業', workType: '高處作業與墜落防護' },
  },
  {
    pattern: /教育訓練|回訓|在職訓練|新進/,
    value: { topic: '職業安全衛生教育訓練', workType: '人員進場與教育訓練' },
  },
  {
    pattern: /承攬|共同作業|協議組織|危害告知|原事業單位/,
    value: { topic: '承攬管理與危害告知', workType: '承攬商共同作業管理' },
  },
];

const OBJECT_RULES: Array<{
  pattern: RegExp;
  label: string;
  synonyms: string[];
}> = [
  // Lifeline / fall protection components
  {
    pattern: /(?:安全母索|母索|生命線).*(?:立柱|支柱|支撐柱|固定柱|錨錠點|錨定點|固定點)|(?:立柱|支柱|母索柱).*(?:安全母索|母索)/,
    label: '安全母索立柱／錨錠點',
    synonyms: ['錨錠點', '母索錨錠點', '水平安全母索', '安全母索', '間距'],
  },
  {
    pattern: /水平安全母索|水平母索/,
    label: '水平安全母索',
    synonyms: ['水平安全母索', '錨錠點', '垂直淨空高度', '安全母索'],
  },
  {
    pattern: /垂直安全母索|垂直母索/,
    label: '垂直安全母索',
    synonyms: ['垂直安全母索', '尾端脫落', '共用', '安全母索'],
  },
  {
    pattern: /安全母索|母索|生命線/,
    label: '安全母索',
    synonyms: ['安全母索', '最小斷裂強度', '錨錠', '水平安全母索', '垂直安全母索'],
  },
  {
    pattern: /安全網/,
    label: '安全網',
    synonyms: ['安全網', '攔截高度', '工作面'],
  },
  {
    pattern: /安全帶|背負式|防墜器/,
    label: '安全帶／防墜器',
    synonyms: ['安全帶', '全身背負式安全帶', 'CNS14253-1', '捲揚式防墜器'],
  },
  // Scaffolding components
  {
    pattern: /壁連座|繫牆|拉牆|與構造物連接/,
    label: '壁連座／繫牆桿',
    synonyms: ['壁連座', '繫牆桿', '與構造物妥實連接', '構造物'],
  },
  {
    pattern: /(?:施工架|鷹架|單管|原木|圓竹).*(?:立柱|支柱)|立柱.*(?:頂點|載重|間距|間隔)/,
    label: '施工架立柱',
    synonyms: ['立柱', '單管式鋼管施工架', '原木施工架', '圓竹', '立柱頂點'],
  },
  {
    pattern: /工作[臺台]|踏板|跳板|板料/,
    label: '工作臺／踏板',
    synonyms: ['工作臺', '踏板', '活動式踏板', '板料', '覆工板'],
  },
  // Guardrail & opening components
  {
    pattern: /腳趾板|踢腳板/,
    label: '腳趾板',
    synonyms: ['腳趾板', '護欄'],
  },
  {
    pattern: /中欄杆|中間欄杆/,
    label: '中欄杆',
    synonyms: ['中欄杆', '中間欄杆', '上下開口距離', '護欄'],
  },
  {
    pattern: /上欄杆/,
    label: '上欄杆',
    synonyms: ['上欄杆', '護欄'],
  },
  {
    pattern: /護欄.*(?:杆柱|立柱|支柱)|(?:鋼管|木材).*護欄/,
    label: '護欄杆柱',
    synonyms: ['杆柱', '相鄰間距', '護欄', '直徑'],
  },
  {
    pattern: /護蓋|蓋板|柵狀|柵條/,
    label: '開口護蓋／柵條',
    synonyms: ['護蓋', '柵狀構造', '柵條', '黃色', '開口'],
  },
  {
    pattern: /護欄/,
    label: '護欄',
    synonyms: ['護欄', '上欄杆', '中欄杆', '腳趾板', '杆柱'],
  },
  // Ladders / access
  {
    pattern: /合梯|A字梯/,
    label: '合梯',
    synonyms: ['合梯', '梯腳', '夾角', '金屬扣具'],
  },
  {
    pattern: /移動梯|直梯/,
    label: '移動梯',
    synonyms: ['移動梯', '寬度', '防滑'],
  },
  {
    pattern: /固定梯/,
    label: '固定梯',
    synonyms: ['固定梯', '踏條', '護籠'],
  },
  {
    pattern: /易踏穿|屋頂/,
    label: '屋頂／易踏穿屋面',
    synonyms: ['屋頂', '易踏穿', '踏板', '斜度'],
  },
  // Lifting components
  {
    pattern: /防滑舌片|吊鉤|吊具|脫落裝置/,
    label: '起重機吊鉤／防滑舌片',
    synonyms: ['吊鉤', '吊具', '防止吊舉中所吊物體脫落之裝置', '安全係數'],
  },
  {
    pattern: /過捲/,
    label: '過捲預防裝置',
    synonyms: ['過捲預防裝置', '直動式過捲預防裝置', '捲揚胴'],
  },
  {
    pattern: /鋼索/,
    label: '吊掛用鋼索',
    synonyms: ['鋼索', '素線截斷', '公稱直徑', '扭結'],
  },
  {
    pattern: /吊鏈/,
    label: '吊掛用吊鏈',
    synonyms: ['吊鏈', '延伸長度', '斷面直徑', '龜裂'],
  },
  {
    pattern: /纖維索|吊帶/,
    label: '吊掛用纖維索／吊帶',
    synonyms: ['纖維索', '子索', '吊掛用具'],
  },
  {
    pattern: /吊耳/,
    label: '吊耳',
    synonyms: ['吊耳', '吊掛物', '平衡'],
  },
  {
    pattern: /捲揚機/,
    label: '捲揚機',
    synonyms: ['捲揚機', '防止超過負荷裝置', '吊運物料'],
  },
  {
    pattern: /起重機|吊車|天車|塔吊|吊掛/,
    label: '起重機具／吊掛作業',
    synonyms: ['起重機具', '吊掛物', '固定式起重機', '吊掛'],
  },
  // Confined space components
  {
    pattern: /氧氣|氣體濃度|測定|缺氧/,
    label: '氧氣及危害物質濃度測定',
    synonyms: ['氧氣', '危害物質濃度', '測定儀器', '連續確認', '缺氧'],
  },
  {
    pattern: /通風|換氣|送風/,
    label: '通風換氣設備',
    synonyms: ['通風換氣設備', '連續有效運轉', '保存三年'],
  },
  {
    pattern: /進入許可|點名|許可證/,
    label: '局限空間進入許可',
    synonyms: ['進入許可', '點名登記', '保存三年', '簽署'],
  },
  {
    pattern: /危害防止計畫|緊急救援|吊升/,
    label: '局限空間危害防止與救援設備',
    synonyms: ['危害防止計畫', '緊急救援設備', '全身背負式安全帶'],
  },
  // Electrical components
  {
    pattern: /漏電斷路器|ELCB/,
    label: '漏電斷路器',
    synonyms: ['漏電斷路器', '高敏感度', '高速型', '臨時用電設備', '一百五十伏特'],
  },
  {
    pattern: /電焊機|電焊|自動電擊防止/,
    label: '交流電焊機／自動電擊防止裝置',
    synonyms: ['交流電焊機', '自動電擊防止裝置', '良導體', '狹小空間'],
  },
  {
    pattern: /高壓電路|特高壓|接近界限/,
    label: '高壓／特高壓帶電電路',
    synonyms: ['高壓電路', '特高壓', '接近界限距離', '六十公分', '絕緣用防護裝備'],
  },
  {
    pattern: /電燈|臨時配線|護罩/,
    label: '攜帶型電燈／臨時配線',
    synonyms: ['攜帶型電燈', '臨時配線', '護罩', '帶電部分'],
  },
  {
    pattern: /停電|開路|檢電|上鎖|放電/,
    label: '停電作業電路與開關',
    synonyms: ['開路', '上鎖', '禁止送電', '放電', '檢電器具'],
  },
];

const PURPOSE_RULES: Array<{
  pattern: RegExp;
  label: string;
  synonyms: string[];
  dimension: NumericDimension | null;
  dimensionLabel: string | null;
  units: string[];
}> = [
  {
    pattern: /間隔|間距|每隔|幾公尺.*一[支根座處]|相距|距離.*至少一/,
    label: '設置間距',
    synonyms: ['間距', '最大間距', '相鄰間距', '每隔', '錨錠點'],
    dimension: 'spacing',
    dimensionLabel: '間距／間隔',
    units: ['公尺', '公分'],
  },
  {
    pattern: /縫隙|間隙|開口距離|柵條間隔|空隙|網目/,
    label: '縫隙／開口上限',
    synonyms: ['縫隙', '間隙', '開口距離', '柵條間隔', '網目'],
    dimension: 'gap',
    dimensionLabel: '縫隙／間隙',
    units: ['公分', '平方公分'],
  },
  {
    pattern: /多寬|寬度|寬幾/,
    label: '最小寬度規格',
    synonyms: ['寬度'],
    dimension: 'width',
    dimensionLabel: '寬度',
    units: ['公分', '公尺'],
  },
  {
    pattern: /多高|高度|高差|攔截高度|低於.*頂點|幾公尺以上/,
    label: '高度門檻／規格',
    synonyms: ['高度', '淨空高度', '攔截高度', '高差'],
    dimension: 'height',
    dimensionLabel: '高度',
    units: ['公尺', '公分'],
  },
  {
    pattern: /厚度|壁厚|管厚|直徑|斷面/,
    label: '厚度／直徑／斷面規格',
    synonyms: ['厚度', '直徑', '斷面'],
    dimension: 'thickness',
    dimensionLabel: '厚度／直徑',
    units: ['公分', '公釐', 'mm', '平方公分'],
  },
  {
    pattern: /角度|夾角|傾斜|斜度|幾度/,
    label: '角度／斜度限制',
    synonyms: ['夾角', '傾斜', '斜度', '度'],
    dimension: 'angle',
    dimensionLabel: '角度',
    units: ['度'],
  },
  {
    pattern: /強度|拉力|荷重|載重|安全係數|幾公斤|多少公斤/,
    label: '強度／荷重／安全係數',
    synonyms: ['斷裂強度', '拉力', '荷重', '載重', '安全係數'],
    dimension: 'strength',
    dimensionLabel: '強度／荷重',
    units: ['公斤', '倍'],
  },
  {
    pattern: /伏特|電壓|幾伏/,
    label: '電壓門檻',
    synonyms: ['對地電壓', '伏特', '高壓', '特高壓'],
    dimension: 'voltage',
    dimensionLabel: '電壓',
    units: ['伏特', 'V', '千伏特'],
  },
  {
    pattern: /毫安培|mA|動作電流|動作時間|幾秒跳脫|感度電流/,
    label: '漏電斷路器動作電流／時間規格',
    synonyms: ['高敏感度', '高速型', '漏電斷路器'],
    dimension: 'current',
    dimensionLabel: '動作電流／時間',
    units: ['毫安培', 'mA', '秒'],
  },
  {
    pattern: /氧氣.*濃度|低於多少|百分之幾|濃度.*標準|濃度.*下限/,
    label: '氣體／氧氣濃度標準',
    synonyms: ['氧氣', '濃度', '測定', '缺氧'],
    dimension: 'concentration',
    dimensionLabel: '氣體濃度',
    units: ['%', '百分比', 'ppm'],
  },
  {
    pattern: /保存多久|保存幾年|留存.*年|紀錄.*保存/,
    label: '紀錄保存年限',
    synonyms: ['保存', '留存紀錄', '三年'],
    dimension: 'retention',
    dimensionLabel: '保存年限',
    units: ['年'],
  },
  {
    pattern: /時數|幾小時|多久回訓/,
    label: '教育訓練時數',
    synonyms: ['時數', '小時', '教育訓練'],
    dimension: 'hours',
    dimensionLabel: '訓練時數',
    units: ['小時'],
  },
  {
    pattern: /接近.*距離|離.*幾公分|前方.*幾公尺|步行.*距離|至少保持.*距離/,
    label: '安全距離／淨距',
    synonyms: ['距離', '淨距', '前方', '接近界限距離'],
    dimension: 'distance',
    dimensionLabel: '安全距離',
    units: ['公尺', '公分'],
  },
  {
    pattern: /截斷|減少.*%|報廢|禁用|不得使用|延伸長度/,
    label: '禁用／報廢數值標準',
    synonyms: ['不得', '百分之', '截斷', '延伸長度', '減少'],
    dimension: 'ratio',
    dimensionLabel: '損耗比例上限',
    units: ['%', '百分之'],
  },
  {
    pattern: /幾條|幾個人|幾名|同時掛|共用/,
    label: '人數／繫掛數量限制',
    synonyms: ['一條安全帶', '一名勞工', '二人共用', '條數'],
    dimension: 'count',
    dimensionLabel: '數量限制',
    units: ['條', '人', '名'],
  },
  {
    pattern: /定期檢查|檢查頻率|多久檢查|自動檢查/,
    label: '檢查頻率與項目',
    synonyms: ['每年', '每月', '定期實施檢查', '檢查'],
    dimension: 'general',
    dimensionLabel: '檢查週期',
    units: ['年', '月', '日'],
  },
  {
    pattern: /規定|要求|應注意|應該怎麼|如何|需要什麼|項目|義務|措施|禁止/,
    label: '法定安全規定與措施',
    synonyms: ['規定', '措施', '裝置'],
    dimension: null,
    dimensionLabel: null,
    units: [],
  },
];

export function analyzeDay7Intent(rawQuery: string): Day7IntentAnalysis {
  const q = rawQuery.trim();

  // 1. Collect matched site-vernacular synonyms
  const expandedSynonyms: Array<{ from: string; to: string }> = [];
  const expandedTextParts = [q];
  for (const item of SITE_SYNONYM_MAP) {
    if (q.includes(item.colloquial)) {
      for (const off of item.official) {
        if (!expandedSynonyms.some((s) => s.from === item.colloquial && s.to === off)) {
          expandedSynonyms.push({ from: item.colloquial, to: off });
        }
        if (!expandedTextParts.includes(off)) {
          expandedTextParts.push(off);
        }
      }
    }
  }
  const expandedText = expandedTextParts.join(' ');

  // 2. Topic & WorkType
  let topic = '一般職業安全衛生';
  let workType = '一般營造／現場作業';
  for (const rule of TOPIC_RULES) {
    if (rule.pattern.test(q) || rule.pattern.test(expandedText)) {
      topic = rule.value.topic;
      workType = rule.value.workType;
      break;
    }
  }

  // 3. Specific Target Object / Component (most specific rule first!)
  let targetObject: string | null = null;
  let targetObjectSynonyms: string[] = [];
  for (const rule of OBJECT_RULES) {
    if (rule.pattern.test(q)) {
      targetObject = rule.label;
      targetObjectSynonyms = [...rule.synonyms];
      break;
    }
  }

  // 4. Query Purpose & Numeric Requirement
  let queryPurpose = '法定安全規定查詢';
  let purposeSynonyms: string[] = [];
  let dimension: NumericDimension | null = null;
  let dimensionLabel: string | null = null;
  let expectedUnits: string[] = [];

  for (const rule of PURPOSE_RULES) {
    if (rule.pattern.test(q)) {
      queryPurpose = rule.label;
      purposeSynonyms = [...rule.synonyms];
      dimension = rule.dimension;
      dimensionLabel = rule.dimensionLabel;
      expectedUnits = [...rule.units];
      break;
    }
  }

  const explicitNumericCue =
    /(?:多少|幾公分|幾公尺|幾公釐|幾mm|多寬|多高|多厚|幾度|幾公斤|幾小時|幾年|幾伏|幾毫安培|mA|百分之|幾%|幾條|幾人|至少|不得超過|不得大於|上限|下限|最大|最小|間隔|間距|縫隙|間隙|寬度|高度|厚度|直徑|安全係數)/.test(
      q
    );
  const numericRequired = Boolean(dimension !== null || explicitNumericCue);

  // 5. Applicable Conditions detected in question
  const applicableConditions: string[] = [];
  if (/高度?[二2]公尺以上|2\s*m\s*以上|高處/.test(q)) applicableConditions.push('高度二公尺以上');
  if (/水平/.test(q)) applicableConditions.push('水平設置');
  if (/垂直/.test(q)) applicableConditions.push('垂直設置');
  if (/單管/.test(q)) applicableConditions.push('單管式鋼管施工架');
  if (/框式/.test(q)) applicableConditions.push('框式鋼管施工架');
  if (/原木/.test(q)) applicableConditions.push('原木施工架');
  if (/鋼管/.test(q)) applicableConditions.push('鋼管構造');
  if (/木材|木板/.test(q)) applicableConditions.push('木質構材');
  if (/狹小空間/.test(q)) applicableConditions.push('狹小空間');
  if (/潮濕|含水|鋼架|金屬板|良導體/.test(q)) applicableConditions.push('潮濕或良導體場所');
  if (/臨時用電|臨時電/.test(q)) applicableConditions.push('建築或工程臨時用電');
  if (/易踏穿/.test(q)) applicableConditions.push('易踏穿材料屋頂');
  if (/車輛通行|車子/.test(q)) applicableConditions.push('供車輛通行');
  if (/直動式/.test(q)) applicableConditions.push('直動式過捲預防裝置');
  if (/金屬網|塑膠網/.test(q)) applicableConditions.push('以網遮覆空隙');

  // 6. Build focused Pass-2 reformulated search terms combining object + purpose official synonyms
  const reformulatedSet = new Set<string>();
  for (const s of targetObjectSynonyms) reformulatedSet.add(s);
  for (const s of purposeSynonyms) reformulatedSet.add(s);
  for (const c of applicableConditions) reformulatedSet.add(c);

  return {
    workType,
    topic,
    targetObject,
    targetObjectSynonyms,
    queryPurpose,
    purposeSynonyms,
    numericRequirement: {
      required: numericRequired,
      dimension: dimension ?? (explicitNumericCue ? 'general' : null),
      dimensionLabel: dimensionLabel ?? (explicitNumericCue ? '法定數值與單位' : null),
      expectedUnits,
    },
    applicableConditions,
    expandedSynonyms,
    reformulatedTerms: Array.from(reformulatedSet).slice(0, 10),
  };
}
