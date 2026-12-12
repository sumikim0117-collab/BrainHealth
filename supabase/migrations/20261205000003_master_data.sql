-- =====================================================================
-- Brain Health MVP v1.0 : 마스터 데이터 초안
-- ※ 모든 평가 기준·추천 규칙·운동 콘텐츠는 validation/approval_status = 'draft'
--   전문가 검토·원문 대조 후 시스템 관리자 화면에서 'approved'로 변경해야 운영 환경에서 사용된다.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 평가도구 (명세서 3.1). P1은 비활성으로 등록만 한다.
-- ---------------------------------------------------------------------
insert into public.assessment_types (code, name, category, unit, direction, min_value, max_value, priority, active, display_order, description) values
('MOCA',          'MoCA (몬트리올 인지평가)',      'brain',           '점',   1,  0,   30,  'P0', true,  10, '검사 사용권·국내 규준 확인 후 확정'),
('CIST',          'CIST (인지선별검사)',            'brain',           '점',   1,  0,   30,  'P0', true,  11, '연령·교육수준별 국내 규준 등록 필요'),
('GRIP',          '악력',                           'muscle',          'kg',   1,  0,   80,  'P0', true,  20, '최대값을 대표값으로 사용'),
('FIVE_STS',      '5회 의자 일어서기 (5STS)',       'muscle',          '초',  -1,  3,   60,  'P0', true,  21, null),
('GAIT_4M',       '4m 일반 보행속도',               'mobility',        'm/s',  1,  0.1, 2.5, 'P0', true,  30, '거리·시간으로 속도 자동 계산'),
('TUG',           'TUG (일어나 걸어가기)',          'mobility',        '초',  -1,  3,   60,  'P0', true,  31, null),
('SPPB_BALANCE',  'SPPB 균형검사',                  'balance',         '점',   1,  0,   4,   'P0', true,  40, '자세별 유지시간으로 점수 자동 계산'),
('DUAL_TASK',     '이중과제 보행 및 인지과제',      'motor_cognitive', 'm/s',  1,  0.1, 2.5, 'P0', true,  50, '단일·이중과제 자료로 DTC 자동 계산'),
('STROOP',        'Stroop Test',                    'brain',           '초',  -1,  0,   600, 'P1', false, 12, '후속 개발'),
('CHAIR_STAND_30','30초 의자 일어서기',             'muscle',          '회',   1,  0,   60,  'P1', false, 22, '후속 개발'),
('TWO_MIN_STEP',  '2분 제자리 걷기 (2MST)',         'aerobic',         '회',   1,  0,   250, 'P1', false, 60, '후속 개발'),
('ASMI',          '근육량 및 ASMI',                 'body_composition','kg/m²',1,  2,   15,  'P1', false, 70, '후속 개발');

-- ---------------------------------------------------------------------
-- 평가 기준 초안 (명세서 4.2). comparison 조건에 해당하면 "관리 필요"
-- ---------------------------------------------------------------------
insert into public.reference_standards
  (metric_code, reference_version, label, age_min, age_max, sex, cutoff_value, comparison, direction, reference_type, mdc, mcid, source, note) values
('GRIP', 'draft-2026.12', '악력 저하 참고 기준 (남성)', 60, null, 'M', 28, 'lt', 1, 'screening', null, null,
  'AWGS 2025 합의문 (원문 대조 필요)', '기획 문서의 65세 이상 기준값. 60–64세 적용 여부 전문가 결정 필요'),
('GRIP', 'draft-2026.12', '악력 저하 참고 기준 (여성)', 60, null, 'F', 18, 'lt', 1, 'screening', null, null,
  'AWGS 2025 합의문 (원문 대조 필요)', '기획 문서의 65세 이상 기준값. 60–64세 적용 여부 전문가 결정 필요'),
('FIVE_STS', 'draft-2026.12', '5회 의자 일어서기 수행 저하 참고 기준', 60, null, null, 12, 'ge', -1, 'screening', null, null,
  'AWGS 신체수행 기준 (원문 대조 필요)', null),
('GAIT_SPEED', 'draft-2026.12', '일반 보행속도 저하 참고 기준', 60, null, null, 1.0, 'lt', 1, 'screening', 0.05, 0.10,
  'AWGS 신체수행 기준, Perera 등 보행속도 의미 있는 변화 연구 (원문 대조 필요)', '변화 참고값: 작은 변화 +0.05, 의미 있는 변화 +0.10 m/s. 모든 대상군에 동일 적용 불가'),
('TUG', 'draft-2026.12', 'TUG 수행 저하 참고 기준', 60, null, null, 13.5, 'ge', -1, 'screening', null, null,
  '지역사회 노인 낙상 위험 관련 연구 (원문 대조 필요)', null),
('SPPB_BALANCE', 'draft-2026.12', 'SPPB 균형 하위점수 관리 참고 기준', 60, null, null, 4, 'lt', 1, 'screening', null, null,
  'SPPB 표준 프로토콜 (원문 대조 필요)', '만점(4점) 미만을 균형 관리 대상으로 보는 임시 기준'),
('MOCA', 'draft-2026.12', 'MoCA 인지기능 관리 참고 기준', 60, null, null, 23, 'lt', 1, 'screening', null, null,
  'MoCA 한국판 규준 연구 (사용권·원문 대조 필요)', '교육수준 보정 방법 전문가 확정 필요. 치매 진단 기준이 아님'),
('MOTOR_DTC', 'draft-2026.12', 'Motor DTC 추가 관리 참고값', 60, null, null, 20, 'ge', -1, 'norm', null, null,
  '임시 검토값 (근거 미확정)', 'DTC는 분류에 쓰지 않는 추가 관리 지표. 기준값 전문가 확정 필요');
-- CIST는 연령·성별·교육수준별 국내 규준을 등록하기 전까지 기준 없음 → 분류 보류로 처리된다.

-- ---------------------------------------------------------------------
-- 운동 콘텐츠 초안 (명세서 6.2·6.3) — 카테고리별 최소 구성
-- contraindication_tags: knee, back, shoulder, wrist, floor, standing_unsupported, dizziness
-- ---------------------------------------------------------------------
insert into public.exercise_library
  (exercise_code, name, category, subcategory, target_function, assessment_mapping, difficulty_level, position,
   cognitive_task, equipment, duration_min, repetition, sets, intensity, rest_time_sec, safety_condition,
   contraindication_tags, progression, regression, description, evidence_source) values
-- 준비운동
('CW-01','앉아서 관절 돌리기','COMMON','warmup','관절 가동성',array[]::text[],1,'seated',null,'의자',5,10,1,'매우 가벼움',0,'통증이 생기는 범위는 피한다',array[]::text[],'속도·범위 증가','범위 축소','목·어깨·손목·발목을 천천히 돌린다','전문가 검토 전 초안'),
('CW-02','의자 잡고 제자리 걷기','COMMON','warmup','순환·체온 상승',array[]::text[],1,'standing',null,'의자',5,null,1,'가벼움',0,'의자 등받이를 잡고 실시',array[]::text[],'무릎 높이 증가','앉아서 발 구르기','의자를 잡고 팔을 흔들며 제자리에서 걷는다','전문가 검토 전 초안'),
('CW-03','앉아서 팔다리 흔들기','COMMON','warmup','순환',array[]::text[],1,'seated',null,'의자',5,null,1,'가벼움',0,null,array[]::text[],'음악 템포 증가','속도 감소','앉은 자세로 팔과 다리를 번갈아 흔든다','전문가 검토 전 초안'),
-- 정리운동
('CC-01','앉아서 전신 스트레칭','COMMON','cooldown','유연성·이완',array[]::text[],1,'seated',null,'의자',5,null,1,'매우 가벼움',0,'반동 없이 15초 유지',array[]::text[],'유지시간 증가','범위 축소','목, 어깨, 허리, 허벅지 뒤를 순서대로 늘인다','전문가 검토 전 초안'),
('CC-02','호흡과 이완','COMMON','cooldown','이완',array[]::text[],1,'seated',null,'의자',3,null,1,'매우 가벼움',0,null,array[]::text[],null,null,'4초 들이마시고 6초 내쉬는 호흡을 반복한다','전문가 검토 전 초안'),
('CC-03','의자 잡고 종아리 늘이기','COMMON','cooldown','유연성',array[]::text[],1,'standing',null,'의자',3,null,2,'매우 가벼움',0,'의자를 잡고 실시',array['dizziness']::text[],'유지시간 증가','앉아서 발목 당기기','한 발을 뒤로 빼고 뒤꿈치를 바닥에 붙여 종아리를 늘인다','전문가 검토 전 초안'),
-- 하지 근력
('ML-01','의자 앉았다 일어서기','MUSCLE','strength_lower','하지 근력',array['FIVE_STS','GAIT_SPEED']::text[],2,'standing',null,'의자',null,8,2,'보통 (자각강도 4–5)',60,'팔걸이 있는 의자 사용, 무릎 통증 시 중단',array['knee']::text[],'팔 사용 없이, 반복 증가','손으로 짚고 일어서기','팔짱을 끼고 의자에서 일어섰다 천천히 앉는다','전문가 검토 전 초안'),
('ML-02','앉아서 무릎 펴기','MUSCLE','strength_lower','대퇴사두근 근력',array['FIVE_STS']::text[],1,'seated',null,'의자, 발목 모래주머니(선택)',null,10,2,'가벼움–보통',45,null,array[]::text[],'모래주머니 추가','범위 축소','앉은 자세에서 한쪽 무릎을 펴 3초 유지 후 내린다','전문가 검토 전 초안'),
('ML-03','의자 잡고 뒤꿈치 들기','MUSCLE','strength_lower','종아리 근력·보행',array['GAIT_SPEED','SPPB_BALANCE']::text[],1,'standing',null,'의자',null,10,2,'가벼움–보통',45,'의자를 잡고 실시',array[]::text[],'한 손만 잡기','앉아서 뒤꿈치 들기','의자를 잡고 뒤꿈치를 들었다 천천히 내린다','전문가 검토 전 초안'),
('ML-04','의자 잡고 옆으로 다리 들기','MUSCLE','strength_lower','고관절 외전근',array['SPPB_BALANCE','TUG']::text[],2,'standing',null,'의자',null,8,2,'보통',45,'몸통이 기울지 않게',array['back']::text[],'탄력밴드 추가','앉아서 무릎 벌리기','의자를 잡고 한쪽 다리를 옆으로 들었다 내린다','전문가 검토 전 초안'),
('ML-05','미니 스쿼트','MUSCLE','strength_lower','하지 근력',array['FIVE_STS']::text[],3,'standing',null,'의자',null,10,3,'보통–약간 힘듦',60,'무릎이 발끝을 넘지 않게, 통증 시 중단',array['knee','standing_unsupported']::text[],'깊이 증가','의자 앉았다 일어서기','의자 앞에 서서 엉덩이를 뒤로 빼며 살짝 앉았다 일어선다','전문가 검토 전 초안'),
-- 상지 근력
('MU-01','탄력밴드 당기기','MUSCLE','strength_upper','등·팔 근력',array['GRIP']::text[],1,'seated','','탄력밴드',null,10,2,'가벼움–보통',45,null,array['shoulder']::text[],'밴드 강도 증가','범위 축소','앉아서 밴드를 앞으로 잡고 팔꿈치를 뒤로 당긴다','전문가 검토 전 초안'),
('MU-02','공 쥐기','MUSCLE','strength_upper','악력',array['GRIP']::text[],1,'seated',null,'말랑한 공',null,10,2,'보통',30,'손목 통증 시 중단',array['wrist']::text[],'단단한 공','유지시간 단축','공을 3초간 힘껏 쥐었다 편다','전문가 검토 전 초안'),
('MU-03','벽 밀기','MUSCLE','strength_upper','가슴·팔 근력',array['GRIP']::text[],2,'standing',null,'벽',null,8,2,'보통',60,'미끄럽지 않은 바닥',array['shoulder','wrist']::text[],'벽과 거리 증가','거리 축소','벽에 손을 짚고 팔을 굽혔다 편다','전문가 검토 전 초안'),
('MU-04','탄력밴드 가슴 밀기','MUSCLE','strength_upper','가슴·팔 근력',array['GRIP']::text[],2,'seated',null,'탄력밴드',null,10,2,'보통',45,null,array['shoulder']::text[],'밴드 강도 증가','밴드 없이','등 뒤로 밴드를 두르고 팔을 앞으로 민다','전문가 검토 전 초안'),
-- 코어
('MC-01','앉아서 복부 힘주기','MUSCLE','strength_core','코어 안정성',array['SPPB_BALANCE']::text[],1,'seated',null,'의자',null,8,2,'가벼움',30,null,array[]::text[],'유지시간 증가','유지시간 단축','바르게 앉아 배꼽을 당기며 5초 유지한다','전문가 검토 전 초안'),
('MC-02','앉아서 무릎 번갈아 들기','MUSCLE','strength_core','고관절 굴곡·코어',array['TUG']::text[],1,'seated',null,'의자',null,10,2,'가벼움–보통',30,null,array['back']::text[],'속도 증가','한쪽씩 천천히','앉아서 무릎을 번갈아 가슴 쪽으로 든다','전문가 검토 전 초안'),
('MC-03','의자 잡고 몸통 돌리기','MUSCLE','strength_core','몸통 회전',array['TUG']::text[],2,'standing',null,'의자',null,8,2,'보통',30,null,array['back','dizziness']::text[],'범위 증가','앉아서 실시','서서 의자를 잡고 상체를 좌우로 천천히 돌린다','전문가 검토 전 초안'),
-- 균형·보행
('MB-01','의자 잡고 한발 서기','MUSCLE','balance_gait','정적 균형',array['SPPB_BALANCE']::text[],2,'standing',null,'의자',null,5,2,'보통',30,'반드시 지지물 옆에서',array['dizziness']::text[],'손가락 하나로 지지','양발 좁게 서기','의자를 잡고 한 발을 들어 10초 유지한다','전문가 검토 전 초안'),
('MB-02','일렬로 걷기','MUSCLE','balance_gait','동적 균형',array['SPPB_BALANCE','GAIT_SPEED']::text[],2,'walking',null,'바닥 테이프',null,null,3,'보통',30,'벽 옆에서, 보조자 동행',array['standing_unsupported','dizziness']::text[],'시선 정면 유지','발 간격 넓히기','바닥 선을 따라 발뒤꿈치와 발끝을 붙여 걷는다','전문가 검토 전 초안'),
('MB-03','콘 돌아 방향전환 걷기','MUSCLE','balance_gait','방향전환·기능적 이동',array['TUG']::text[],2,'walking',null,'콘 2개',null,4,2,'보통',45,'미끄럽지 않은 바닥',array['standing_unsupported']::text[],'콘 간격 축소','직선 걷기','3m 앞 콘을 돌아 돌아온다','전문가 검토 전 초안'),
('MB-04','옆으로 걷기','MUSCLE','balance_gait','측방 이동',array['TUG','SPPB_BALANCE']::text[],1,'walking',null,'벽 또는 손잡이',null,null,2,'가벼움',30,'벽을 짚고 실시',array[]::text[],'지지 없이','보폭 축소','벽을 짚고 옆으로 10걸음 걷는다','전문가 검토 전 초안'),
('MB-05','의자 잡고 체중 이동','MUSCLE','balance_gait','지지 기반 균형',array['SPPB_BALANCE']::text[],1,'standing',null,'의자',null,10,2,'가벼움',30,'의자를 잡고 실시',array[]::text[],'앞뒤 이동 추가','범위 축소','의자를 잡고 체중을 좌우로 옮긴다','전문가 검토 전 초안'),
-- 유산소·기능운동
('MA-01','리듬에 맞춰 제자리 걷기','MUSCLE','aerobic','지구력',array['GAIT_SPEED']::text[],1,'standing',null,'음악, 의자',8,null,1,'가벼움–보통 (대화 가능)',0,'의자 옆에서',array[]::text[],'템포 증가','앉아서 발 구르기','음악 박자에 맞춰 제자리 걷기','전문가 검토 전 초안'),
('MA-02','앉아서 리듬 체조','MUSCLE','aerobic','지구력',array[]::text[],1,'seated',null,'음악, 의자',8,null,1,'가벼움–보통',0,null,array[]::text[],'동작 복잡도 증가','동작 단순화','음악에 맞춰 팔·다리 동작을 반복한다','전문가 검토 전 초안'),
('MA-03','실내 지속 걷기','MUSCLE','aerobic','지구력·보행',array['GAIT_SPEED']::text[],2,'walking',null,null,10,null,1,'보통 (약간 숨참)',0,'평탄한 실내 동선',array['standing_unsupported']::text[],'시간 증가','시간 단축','실내 동선을 일정한 속도로 걷는다','전문가 검토 전 초안'),
-- 인지: 기억
('BM-01','단어 목록 기억하기','BRAIN','memory','언어 기억',array['MOCA','CIST']::text[],1,'seated','단어 5–10개 기억 후 회상','단어 카드',10,null,1,'인지 부하 낮음',0,null,array[]::text[],'단어 수 증가','단어 수 감소','단어를 듣고 잠시 후 떠올려 말한다','전문가 검토 전 초안'),
('BM-02','그림 짝 맞추기','BRAIN','memory','시각 기억',array['MOCA','CIST']::text[],1,'seated','카드 위치 기억','그림 카드',10,null,1,'인지 부하 낮음',0,null,array[]::text[],'카드 수 증가','카드 수 감소','뒤집힌 카드에서 같은 그림 짝을 찾는다','전문가 검토 전 초안'),
-- 인지: 주의
('BA-01','숫자 듣고 박수 치기','BRAIN','attention','지속 주의',array['MOCA','CIST']::text[],1,'seated','특정 숫자에 반응',null,8,null,1,'인지 부하 낮음',0,null,array[]::text[],'목표 숫자 2개','속도 감소','불러주는 숫자 중 정해진 숫자에만 박수를 친다','전문가 검토 전 초안'),
('BA-02','표적 찾아 지우기','BRAIN','attention','선택 주의',array['MOCA']::text[],1,'seated','표적 기호 찾기','활동지',10,null,1,'인지 부하 낮음',0,null,array[]::text[],'방해 자극 증가','표적 크기 확대','활동지에서 정해진 기호를 찾아 표시한다','전문가 검토 전 초안'),
-- 인지: 집행기능
('BE-01','색 이름 대신 글자색 말하기','BRAIN','executive','억제조절',array['MOCA']::text[],2,'seated','색-단어 간섭 과제','색 단어 카드',10,null,1,'인지 부하 보통',0,null,array[]::text[],'제시 속도 증가','일치 카드부터','글자의 의미가 아닌 글자 색을 말한다','전문가 검토 전 초안'),
('BE-02','규칙 바꿔 카드 분류','BRAIN','executive','인지 전환',array['MOCA']::text[],2,'seated','색·모양 규칙 전환','분류 카드',10,null,1,'인지 부하 보통',0,null,array[]::text[],'규칙 전환 빈도 증가','규칙 1개로','색 기준, 모양 기준을 바꿔가며 카드를 분류한다','전문가 검토 전 초안'),
-- 인지: 언어
('BL-01','범주 단어 말하기','BRAIN','language','언어 유창성',array['MOCA','CIST']::text[],1,'seated','범주별 단어 산출',null,8,null,1,'인지 부하 낮음',0,null,array[]::text[],'제한시간 단축','힌트 제공','과일, 동물 등 범주에 속하는 단어를 1분간 말한다','전문가 검토 전 초안'),
-- 인지: 시공간
('BV-01','도형 따라 그리기','BRAIN','visuospatial','시공간 구성',array['MOCA','CIST']::text[],1,'seated','도형 모사','활동지, 연필',10,null,1,'인지 부하 낮음',0,null,array[]::text[],'복잡한 도형','단순 도형','제시된 도형을 보고 똑같이 그린다','전문가 검토 전 초안'),
-- 인지·운동 이중과제
('DT-01','앉아서 발 구르며 숫자 세기','DUAL','dual_task','인지·운동 통합',array['MOTOR_DTC','DUAL_GAIT_SPEED']::text[],1,'seated','숫자 세기','의자',8,null,2,'가벼움',30,null,array[]::text[],'거꾸로 세기','숫자 세기만','앉아서 발을 구르며 1부터 소리 내어 센다','전문가 검토 전 초안'),
('DT-02','공 주고받으며 단어 잇기','DUAL','dual_task','인지·운동 통합',array['MOTOR_DTC']::text[],1,'seated','끝말잇기','가벼운 공',8,null,2,'가벼움',30,null,array[]::text[],'서서 실시','공 굴리기','공을 주고받으며 끝말잇기를 한다','전문가 검토 전 초안'),
('DT-03','의자 잡고 스텝하며 요일 거꾸로','DUAL','dual_task','인지·운동 통합',array['MOTOR_DTC','DUAL_GAIT_SPEED']::text[],2,'standing','요일 역순 말하기','의자',8,null,2,'보통',45,'의자를 잡고 실시',array['dizziness']::text[],'월 역순','요일 순서대로','의자를 잡고 좌우 스텝을 하며 요일을 거꾸로 말한다','전문가 검토 전 초안'),
('DT-04','색 신호 보고 방향 스텝','DUAL','dual_task','반응·전환',array['MOTOR_DTC','TUG']::text[],2,'standing','색 신호-방향 규칙','색 카드',8,null,2,'보통',45,'보조자 동행',array['standing_unsupported']::text[],'규칙 전환','신호 1개','색 카드에 따라 앞·옆으로 스텝한다','전문가 검토 전 초안'),
('DT-05','걸으며 동물 이름 말하기','DUAL','dual_task','보행 중 인지',array['DUAL_GAIT_SPEED','MOTOR_DTC']::text[],2,'walking','범주 단어 산출',null,8,null,2,'보통',45,'평탄한 동선, 보조자 동행',array['standing_unsupported']::text[],'범주 난이도 증가','멈춰서 말하기','걸으면서 동물 이름을 계속 말한다','전문가 검토 전 초안'),
('DT-06','걸으며 3씩 빼기','DUAL','dual_task','보행 중 작업기억',array['DUAL_GAIT_SPEED','MOTOR_DTC']::text[],3,'walking','연속 빼기',null,8,null,2,'보통–약간 힘듦',45,'평탄한 동선, 보조자 동행',array['standing_unsupported','dizziness']::text[],'7씩 빼기','2씩 빼기','걸으면서 100부터 3씩 빼며 말한다','전문가 검토 전 초안');

-- ---------------------------------------------------------------------
-- 추천 규칙 초안 (명세서 6.4·6.5)
-- slots: [{slot, subcategory, count, max_difficulty?}]
-- ---------------------------------------------------------------------
insert into public.recommendation_rules (rule_version, rule_kind, condition_key, goal, slots, priority, note) values
('draft-2026.12','type_template','A','건강 유지 (Active Brain)',
 '[{"slot":"warmup","subcategory":"warmup","count":1},{"slot":"main","subcategory":"strength_lower","count":1},{"slot":"main","subcategory":"strength_upper","count":1},{"slot":"main","subcategory":"balance_gait","count":1},{"slot":"main","subcategory":"dual_task","count":2},{"slot":"cooldown","subcategory":"cooldown","count":1}]',10,null),
('draft-2026.12','type_template','B','인지 집중관리 (Brain Focus)',
 '[{"slot":"warmup","subcategory":"warmup","count":1},{"slot":"main","subcategory":"aerobic","count":1},{"slot":"main","subcategory":"attention","count":1},{"slot":"main","subcategory":"executive","count":1},{"slot":"main","subcategory":"dual_task","count":1,"max_difficulty":2},{"slot":"cooldown","subcategory":"cooldown","count":1}]',10,null),
('draft-2026.12','type_template','C','근육 집중관리 (Muscle Focus)',
 '[{"slot":"warmup","subcategory":"warmup","count":1},{"slot":"main","subcategory":"strength_lower","count":2},{"slot":"main","subcategory":"strength_upper","count":1},{"slot":"main","subcategory":"strength_core","count":1},{"slot":"main","subcategory":"balance_gait","count":1},{"slot":"cooldown","subcategory":"cooldown","count":1}]',10,null),
('draft-2026.12','type_template','D','통합관리 (Brain & Muscle)',
 '[{"slot":"warmup","subcategory":"warmup","count":1},{"slot":"main","subcategory":"strength_lower","count":1,"max_difficulty":1},{"slot":"main","subcategory":"balance_gait","count":1,"max_difficulty":1},{"slot":"main","subcategory":"memory","count":1},{"slot":"main","subcategory":"dual_task","count":1,"max_difficulty":1},{"slot":"cooldown","subcategory":"cooldown","count":1}]',10,null),
('draft-2026.12','finding_addon','MOCA','인지 건강 (인지 자극·추가 평가 연계)',
 '[{"slot":"main","subcategory":"memory","count":1}]',20,null),
('draft-2026.12','finding_addon','GRIP','근육 건강 (전신 저항운동)',
 '[{"slot":"main","subcategory":"strength_upper","count":1}]',20,null),
('draft-2026.12','finding_addon','FIVE_STS','하지 기능',
 '[{"slot":"main","subcategory":"strength_lower","count":1}]',20,null),
('draft-2026.12','finding_addon','GAIT_SPEED','이동능력 (보행·하지 근력·균형)',
 '[{"slot":"main","subcategory":"balance_gait","count":1},{"slot":"main","subcategory":"strength_lower","count":1}]',20,null),
('draft-2026.12','finding_addon','TUG','기능적 이동 (방향전환·동적 균형)',
 '[{"slot":"main","subcategory":"balance_gait","count":1}]',20,null),
('draft-2026.12','finding_addon','SPPB_BALANCE','균형',
 '[{"slot":"main","subcategory":"balance_gait","count":1}]',20,null),
('draft-2026.12','finding_addon','MOTOR_DTC','인지·운동 통합 (단계별 복합훈련)',
 '[{"slot":"main","subcategory":"dual_task","count":1}]',20,null);
