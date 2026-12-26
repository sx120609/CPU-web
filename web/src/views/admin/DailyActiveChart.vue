<template>
  <VChart :option="option" :theme="theme" autoresize />
</template>

<script setup lang="ts">
import { use } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, LegendComponent, TooltipComponent } from "echarts/components";
import type { EChartsOption } from "echarts";
import VChart from "vue-echarts/csp";
import "vue-echarts/csp/style.css";
import { useAdminChartTheme } from "./useAdminChartTheme";

use([CanvasRenderer, LineChart, BarChart, GridComponent, LegendComponent, TooltipComponent]);

defineProps<{ option: EChartsOption }>();
const theme = useAdminChartTheme();
</script>
