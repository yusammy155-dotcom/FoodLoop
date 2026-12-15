/**
 * 原创 SVG 健身小猫。mood 决定眼睛和嘴形。
 * 4 种状态：开心 / 健康 / 疲惫 / 生病
 */
export default function CatSvg({ mood }: { mood: string }) {
  // 不同状态的眼睛/嘴
  const eyes: Record<string, any> = {
    '开心':  { l: 'M100 120 Q108 108 116 120', r: 'M144 120 Q152 108 160 120' },
    '健康':  { l: 'M104 120 L112 120',           r: 'M148 120 L156 120' },
    '疲惫':  { l: 'M100 120 L116 120',           r: 'M144 120 L160 120' },
    '生病':  { l: 'M100 116 L116 124',           r: 'M144 124 L160 116' },
  }
  const eyesKey = mood in eyes ? mood : '健康'
  const eyesVal = eyes[eyesKey]

  const mouthMap: Record<string, string> = {
    '开心':  'M120 145 Q128 155 136 145',
    '健康':  'M120 148 L136 148',
    '疲惫':  'M120 150 Q128 145 136 150',
    '生病':  'M120 152 Q128 148 136 152',
  }
  const mouthVal = mouthMap[mood in mouthMap ? mood : '健康']

  const bodyColorMap: Record<string, string> = {
    '开心': '#F3D6B5',
    '健康': '#E4CB91',
    '疲惫': '#D5E1D3',
    '生病': '#D7A8A6',
  }
  const bodyColor = bodyColorMap[mood in bodyColorMap ? mood : '健康']

  return (
    <svg width="180" height="180" viewBox="0 0 240 240">
      {/* 身体 */}
      <ellipse cx="120" cy="170" rx="60" ry="40" fill={bodyColor} />
      {/* 头 */}
      <circle cx="120" cy="110" r="55" fill="#FBF7EF" stroke="#3A2922" strokeWidth="2" />
      {/* 耳朵 */}
      <polygon points="80,75 70,35 105,60" fill="#FBF7EF" stroke="#3A2922" strokeWidth="2" />
      <polygon points="160,75 170,35 135,60" fill="#FBF7EF" stroke="#3A2922" strokeWidth="2" />
      {/* 眼睛 */}
      <path d={eyesVal.l} stroke="#3A2922" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d={eyesVal.r} stroke="#3A2922" strokeWidth="3" fill="none" strokeLinecap="round" />
      {/* 鼻子 */}
      <polygon points="120,130 125,135 115,135" fill="#B65A4A" />
      {/* 嘴 */}
      <path d={mouthVal} stroke="#3A2922" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      {/* 胡须 */}
      <line x1="60" y1="135" x2="95" y2="138" stroke="#89766A" strokeWidth="1" />
      <line x1="60" y1="145" x2="95" y2="143" stroke="#89766A" strokeWidth="1" />
      <line x1="180" y1="135" x2="145" y2="138" stroke="#89766A" strokeWidth="1" />
      <line x1="180" y1="145" x2="145" y2="143" stroke="#89766A" strokeWidth="1" />
      {/* 尾巴 */}
      <path d="M175 170 Q200 150 195 120" stroke="#3A2922" strokeWidth="4" fill="none" strokeLinecap="round" />
    </svg>
  )
}
