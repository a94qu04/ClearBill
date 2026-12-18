<script setup lang="ts">
import { computed } from 'vue'
import { Globe } from 'lucide-vue-next'
import {
  getCurrencyFlagEmoji,
  getCurrencyRegionCode,
} from '@/core/currencyCatalog'

const props = withDefaults(
  defineProps<{
    currency: string
    size?: 'xs' | 'sm' | 'md'
  }>(),
  {
    size: 'sm',
  },
)

const region = computed(() => getCurrencyRegionCode(props.currency))
const fallbackEmoji = computed(() => getCurrencyFlagEmoji(props.currency))

const sizeClass = computed(() => {
  switch (props.size) {
    case 'xs':
      return 'h-3 w-4 rounded-[2px]'
    case 'md':
      return 'h-4 w-[22px] rounded-[3px]'
    default:
      return 'h-3.5 w-5 rounded-[3px]'
  }
})
</script>

<template>
  <!-- 跨平台彩色國旗 SVG（Windows/iOS/Android 皆清楚呈現，無需外部 CDN） -->
  <span
    class="inline-flex shrink-0 items-center justify-center overflow-hidden shadow-xs ring-1 ring-black/15"
    :class="sizeClass"
    aria-hidden="true"
  >
    <!-- 台灣 TWD -->
    <svg v-if="region === 'TW'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#FE0000" />
      <rect width="12" height="8.5" fill="#000095" />
      <circle cx="6" cy="4.25" r="2.2" fill="#FFFFFF" />
      <circle cx="6" cy="4.25" r="1.45" fill="#000095" />
      <circle cx="6" cy="4.25" r="1.1" fill="#FFFFFF" />
    </svg>

    <!-- 日本 JPY -->
    <svg v-else-if="region === 'JP'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#FFFFFF" />
      <circle cx="12" cy="8" r="4.5" fill="#BC002D" />
    </svg>

    <!-- 韓國 KRW -->
    <svg v-else-if="region === 'KR'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#FFFFFF" />
      <!-- 四卦簡化筆畫 -->
      <g stroke="#111827" stroke-width="1" stroke-linecap="round">
        <line x1="3.4" y1="3.4" x2="6.2" y2="5.4" />
        <line x1="2.7" y1="4.5" x2="5.5" y2="6.5" />
        <line x1="17.8" y1="5.4" x2="20.6" y2="3.4" />
        <line x1="18.5" y1="6.5" x2="21.3" y2="4.5" />
        <line x1="3.4" y1="12.6" x2="6.2" y2="10.6" />
        <line x1="2.7" y1="11.5" x2="5.5" y2="9.5" />
        <line x1="17.8" y1="10.6" x2="20.6" y2="12.6" />
        <line x1="18.5" y1="9.5" x2="21.3" y2="11.5" />
      </g>
      <!-- 太極 -->
      <circle cx="12" cy="8" r="4" fill="#CD2E3A" />
      <path d="M 8 8 A 4 4 0 0 0 16 8 A 2 2 0 0 1 12 8 A 2 2 0 0 0 8 8 Z" fill="#0047A0" />
    </svg>

    <!-- 美國 USD -->
    <svg v-else-if="region === 'US'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#FFFFFF" />
      <rect y="0" width="24" height="2.3" fill="#B22234" />
      <rect y="4.6" width="24" height="2.3" fill="#B22234" />
      <rect y="9.2" width="24" height="2.3" fill="#B22234" />
      <rect y="13.7" width="24" height="2.3" fill="#B22234" />
      <rect width="10.5" height="9.2" fill="#3C3B6E" />
      <g fill="#FFFFFF">
        <circle cx="2.5" cy="2.3" r="0.7" />
        <circle cx="5.25" cy="2.3" r="0.7" />
        <circle cx="8" cy="2.3" r="0.7" />
        <circle cx="3.8" cy="4.6" r="0.7" />
        <circle cx="6.7" cy="4.6" r="0.7" />
        <circle cx="2.5" cy="6.9" r="0.7" />
        <circle cx="5.25" cy="6.9" r="0.7" />
        <circle cx="8" cy="6.9" r="0.7" />
      </g>
    </svg>

    <!-- 歐盟 EUR -->
    <svg v-else-if="region === 'EU'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#003399" />
      <g fill="#FFCC00">
        <circle cx="12" cy="3.2" r="0.8" />
        <circle cx="14.4" cy="3.9" r="0.8" />
        <circle cx="16.1" cy="5.6" r="0.8" />
        <circle cx="16.8" cy="8" r="0.8" />
        <circle cx="16.1" cy="10.4" r="0.8" />
        <circle cx="14.4" cy="12.1" r="0.8" />
        <circle cx="12" cy="12.8" r="0.8" />
        <circle cx="9.6" cy="12.1" r="0.8" />
        <circle cx="7.9" cy="10.4" r="0.8" />
        <circle cx="7.2" cy="8" r="0.8" />
        <circle cx="7.9" cy="5.6" r="0.8" />
        <circle cx="9.6" cy="3.9" r="0.8" />
      </g>
    </svg>

    <!-- 英國 GBP -->
    <svg v-else-if="region === 'GB'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#012169" />
      <path d="M0 0 L24 16 M24 0 L0 16" stroke="#FFFFFF" stroke-width="3.2" />
      <path d="M0 0 L24 16 M24 0 L0 16" stroke="#C8102E" stroke-width="1.5" />
      <path d="M12 0 V16 M0 8 H24" stroke="#FFFFFF" stroke-width="4.5" />
      <path d="M12 0 V16 M0 8 H24" stroke="#C8102E" stroke-width="2.5" />
    </svg>

    <!-- 香港 HKD -->
    <svg v-else-if="region === 'HK'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#DE2910" />
      <g fill="#FFFFFF">
        <circle cx="12" cy="5.2" r="1.6" />
        <circle cx="14.6" cy="7.2" r="1.6" />
        <circle cx="13.6" cy="10.2" r="1.6" />
        <circle cx="10.4" cy="10.2" r="1.6" />
        <circle cx="9.4" cy="7.2" r="1.6" />
      </g>
      <circle cx="12" cy="8" r="1.1" fill="#DE2910" />
    </svg>

    <!-- 中國 CNY -->
    <svg v-else-if="region === 'CN'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#DE2910" />
      <polygon points="5,2.2 5.7,4.2 7.8,4.2 6.1,5.4 6.7,7.4 5,6.2 3.3,7.4 3.9,5.4 2.2,4.2 4.3,4.2" fill="#FFDE00" />
      <g fill="#FFDE00">
        <circle cx="9.5" cy="2.6" r="0.7" />
        <circle cx="10.8" cy="4.3" r="0.7" />
        <circle cx="10.8" cy="6.4" r="0.7" />
        <circle cx="9.4" cy="8" r="0.7" />
      </g>
    </svg>

    <!-- 泰國 THB -->
    <svg v-else-if="region === 'TH'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#A51931" />
      <rect y="2.7" width="24" height="10.6" fill="#FFFFFF" />
      <rect y="5.3" width="24" height="5.4" fill="#2D2A4A" />
    </svg>

    <!-- 越南 VND -->
    <svg v-else-if="region === 'VN'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#DA251D" />
      <polygon points="12,3.4 13.2,7 17,7 13.9,9.2 15.1,12.8 12,10.6 8.9,12.8 10.1,9.2 7,7 10.8,7" fill="#FFFF00" />
    </svg>

    <!-- 新加坡 SGD -->
    <svg v-else-if="region === 'SG'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="8" fill="#EF3340" />
      <rect y="8" width="24" height="8" fill="#FFFFFF" />
      <circle cx="5.8" cy="4" r="2.6" fill="#FFFFFF" />
      <circle cx="6.9" cy="4" r="2.2" fill="#EF3340" />
      <g fill="#FFFFFF">
        <circle cx="8.6" cy="2.6" r="0.55" />
        <circle cx="10" cy="3.6" r="0.55" />
        <circle cx="9.4" cy="5.2" r="0.55" />
        <circle cx="7.8" cy="5.2" r="0.55" />
        <circle cx="7.2" cy="3.6" r="0.55" />
      </g>
    </svg>

    <!-- 澳洲 AUD -->
    <svg v-else-if="region === 'AU'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#00008B" />
      <rect width="11" height="8" fill="#012169" />
      <path d="M0 0 L11 8 M11 0 L0 8" stroke="#FFFFFF" stroke-width="1.4" />
      <path d="M5.5 0 V8 M0 4 H11" stroke="#FFFFFF" stroke-width="2.4" />
      <path d="M5.5 0 V8 M0 4 H11" stroke="#C8102E" stroke-width="1.3" />
      <g fill="#FFFFFF">
        <circle cx="5.5" cy="12" r="1.4" />
        <circle cx="17.5" cy="4" r="0.9" />
        <circle cx="15" cy="7.5" r="0.9" />
        <circle cx="20" cy="7" r="0.9" />
        <circle cx="17.5" cy="12" r="1" />
      </g>
    </svg>

    <!-- 紐西蘭 NZD -->
    <svg v-else-if="region === 'NZ'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#00247D" />
      <rect width="11" height="8" fill="#012169" />
      <path d="M0 0 L11 8 M11 0 L0 8" stroke="#FFFFFF" stroke-width="1.4" />
      <path d="M5.5 0 V8 M0 4 H11" stroke="#FFFFFF" stroke-width="2.4" />
      <path d="M5.5 0 V8 M0 4 H11" stroke="#C8102E" stroke-width="1.3" />
      <g fill="#CC142B" stroke="#FFFFFF" stroke-width="0.45">
        <circle cx="17.5" cy="3.6" r="0.95" />
        <circle cx="15" cy="7.2" r="0.95" />
        <circle cx="20" cy="6.6" r="0.95" />
        <circle cx="17.5" cy="12.2" r="1.1" />
      </g>
    </svg>

    <!-- 加拿大 CAD -->
    <svg v-else-if="region === 'CA'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#FFFFFF" />
      <rect width="6" height="16" fill="#D80621" />
      <rect x="18" width="6" height="16" fill="#D80621" />
      <path d="M12 3.2 L13.1 6.2 L15.6 5.6 L14.4 8.2 L16 9.5 L12.8 9.9 L12.5 12.8 H11.5 L11.2 9.9 L8 9.5 L9.6 8.2 L8.4 5.6 L10.9 6.2 Z" fill="#D80621" />
    </svg>

    <!-- 瑞士 CHF -->
    <svg v-else-if="region === 'CH'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#D52B1E" />
      <rect x="10.2" y="3.2" width="3.6" height="9.6" fill="#FFFFFF" />
      <rect x="7.2" y="6.2" width="9.6" height="3.6" fill="#FFFFFF" />
    </svg>

    <!-- 馬來西亞 MYR -->
    <svg v-else-if="region === 'MY'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#FFFFFF" />
      <rect y="0" width="24" height="2.3" fill="#CC0001" />
      <rect y="4.6" width="24" height="2.3" fill="#CC0001" />
      <rect y="9.2" width="24" height="2.3" fill="#CC0001" />
      <rect y="13.7" width="24" height="2.3" fill="#CC0001" />
      <rect width="12" height="9.2" fill="#010066" />
      <circle cx="5.2" cy="4.6" r="2.6" fill="#FFCC00" />
      <circle cx="6.2" cy="4.6" r="2.1" fill="#010066" />
      <circle cx="8.6" cy="4.6" r="1.2" fill="#FFCC00" />
    </svg>

    <!-- 菲律賓 PHP -->
    <svg v-else-if="region === 'PH'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="8" fill="#0038A8" />
      <rect y="8" width="24" height="8" fill="#CE1126" />
      <polygon points="0,0 11,8 0,16" fill="#FFFFFF" />
      <circle cx="3.8" cy="8" r="1.8" fill="#FCD116" />
    </svg>

    <!-- 印尼 IDR -->
    <svg v-else-if="region === 'ID'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="8" fill="#CE1126" />
      <rect y="8" width="24" height="8" fill="#FFFFFF" />
    </svg>

    <!-- 澳門 MOP -->
    <svg v-else-if="region === 'MO'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#00785E" />
      <path d="M7.5 10.5 Q12 6 16.5 10.5 Z" fill="#FFFFFF" />
      <circle cx="12" cy="4.5" r="0.9" fill="#FFDE00" />
    </svg>

    <!-- 印度 INR -->
    <svg v-else-if="region === 'IN'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="5.3" fill="#FF9933" />
      <rect y="5.3" width="24" height="5.4" fill="#FFFFFF" />
      <rect y="10.7" width="24" height="5.3" fill="#138808" />
      <circle cx="12" cy="8" r="1.9" fill="none" stroke="#000080" stroke-width="0.9" />
    </svg>

    <!-- 瑞典 SEK -->
    <svg v-else-if="region === 'SE'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#006AA7" />
      <rect x="7" width="3.2" height="16" fill="#FECC00" />
      <rect y="6.4" width="24" height="3.2" fill="#FECC00" />
    </svg>

    <!-- 挪威 NOK -->
    <svg v-else-if="region === 'NO'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#BA0C2F" />
      <rect x="6.4" width="4.4" height="16" fill="#FFFFFF" />
      <rect y="5.8" width="24" height="4.4" fill="#FFFFFF" />
      <rect x="7.5" width="2.2" height="16" fill="#00205B" />
      <rect y="6.9" width="24" height="2.2" fill="#00205B" />
    </svg>

    <!-- 墨西哥 MXN -->
    <svg v-else-if="region === 'MX'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="8" height="16" fill="#006847" />
      <rect x="8" width="8" height="16" fill="#FFFFFF" />
      <rect x="16" width="8" height="16" fill="#CE1126" />
      <circle cx="12" cy="8" r="1.7" fill="#8B5A2B" />
    </svg>

    <!-- 土耳其 TRY -->
    <svg v-else-if="region === 'TR'" viewBox="0 0 24 16" class="h-full w-full">
      <rect width="24" height="16" fill="#E30A17" />
      <circle cx="9.6" cy="8" r="3.8" fill="#FFFFFF" />
      <circle cx="10.8" cy="8" r="3" fill="#E30A17" />
      <circle cx="14.5" cy="8" r="1.1" fill="#FFFFFF" />
    </svg>

    <!-- 其他已對應國家：顯示 Emoji -->
    <span v-else-if="fallbackEmoji" class="text-[11px] leading-none">
      {{ fallbackEmoji }}
    </span>

    <!-- 未知幣別：地球圖示 -->
    <Globe v-else class="h-3 w-3 text-slate-300" />
  </span>
</template>
