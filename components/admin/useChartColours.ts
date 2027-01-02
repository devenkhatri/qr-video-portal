'use client';

import { useEffect, useState } from 'react';
import { Chart as ChartJS } from 'chart.js';
import { useTheme } from '@/components/useTheme';

/** Charts are drawn on a canvas, which cannot read CSS settings by itself. */
export interface ChartColours {
  text: string;
  grid: string;
  border: string;
  blue: string;
  green: string;
  purple: string;
  amber: string;
  red: string;
  grey: string;
  palette: string[];
}

/** The same values as the --chart-* settings in globals.css, for before the page can be read */
export const DARK_CHART_COLOURS: ChartColours = {
  text: '#9CA3AF',
  grid: 'rgba(255,255,255,0.05)',
  border: 'rgba(255,255,255,0.06)',
  blue: '#4F9CF9',
  green: '#2ECC71',
  purple: '#9B59B6',
  amber: '#F39C12',
  red: '#E74C3C',
  grey: '#6B7280',
  palette: ['#4F9CF9', '#2ECC71', '#9B59B6', '#F39C12', '#1ABC9C', '#E67E8A', '#7C8CF8', '#E67E22', '#00BCD4', '#8BC34A'],
};

export function chartColoursFrom(setting: (name: string) => string): ChartColours {
  const get = (name: string) => setting(`--chart-${name}`).trim();
  return {
    text: get('text'),
    grid: get('grid'),
    border: get('border'),
    blue: get('1'),
    green: get('2'),
    purple: get('3'),
    amber: get('4'),
    red: get('red'),
    grey: get('grey'),
    palette: DARK_CHART_COLOURS.palette.map((_, i) => get(String(i + 1))),
  };
}

export function useChartColours(): ChartColours {
  const [colours, setColours] = useState(DARK_CHART_COLOURS);
  const { theme } = useTheme();

  useEffect(() => {
    const style = getComputedStyle(document.documentElement);
    const read = chartColoursFrom(name => style.getPropertyValue(name));
    // A stylesheet that has not arrived would leave blanks
    if (read.text) setColours(read);
  }, [theme]);

  ChartJS.defaults.color = colours.text;
  ChartJS.defaults.borderColor = colours.border;
  return colours;
}
