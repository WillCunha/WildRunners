import { useLanguage } from '@/context/LanguageContext';
import {
  getRaceObjectiveLabel,
  type RaceObjectiveDifficulty,
  type RaceObjectiveResult,
} from '@/src/utils/progression';
import React from 'react';
import { raceHudColors as HUD } from './raceHudTheme';
import { StyleSheet, Text, View } from 'react-native';

type Props = {
  objectives: RaceObjectiveResult[];
};

const difficultyLabel: Record<RaceObjectiveDifficulty, string> = {
  easy: 'F',
  medium: 'M',
  hard: 'D',
};

const difficultyBorder: Record<RaceObjectiveDifficulty, string> = {
  easy: HUD.success,
  medium: HUD.yellow,
  hard: HUD.danger,
};


export default function RaceObjectivesHUD({ objectives }: Props) {
  const { language } = useLanguage();

  return (
    <View style={styles.container} pointerEvents="none">
      {objectives.map(objective => (
        <View
          key={objective.id}
          style={[
            styles.chip,
            {
              borderLeftColor: objective.completed ? HUD.success : difficultyBorder[objective.difficulty],
            },
            objective.completed && styles.chipDone,
          ]}
        >
          <View style={styles.mainRow}>
            <Text style={styles.icon}>{objective.icon}</Text>

            <View style={styles.textArea}>
              <Text style={styles.label} numberOfLines={1}>
                {getRaceObjectiveLabel(objective.id, language, true)}
              </Text>

              <View style={styles.metaRow}>
                <Text style={styles.difficulty}>
                  {difficultyLabel[objective.difficulty]}
                </Text>
                <Text
                  style={[
                    styles.progress,
                    objective.completed && styles.progressDone,
                  ]}
                >
                  {objective.completed ? '✓' : objective.progressText}
                </Text>
              </View>
            </View>

            <Text style={styles.xp}>+{objective.xpPossible}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 154,
    alignItems: 'stretch',
    gap: 4,
  },
  chip: {
    minHeight: 31,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 5,
    backgroundColor: HUD.panel,
    borderWidth: 1,
    borderColor: HUD.strokeSoft,
    borderLeftWidth: 3,
  },
  chipDone: {
    backgroundColor: 'rgba(15, 43, 38, 0.94)',
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  icon: {
    width: 20,
    fontSize: 12,
    marginRight: 4,
  },
  textArea: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    color: HUD.text,
    fontSize: 9,
    fontWeight: '900',
  },
  metaRow: {
    marginTop: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  difficulty: {
    color: HUD.muted,
    fontSize: 7,
    fontWeight: '900',
  },
  progress: {
    color: HUD.text,
    fontSize: 8,
    fontWeight: '900',
  },
  progressDone: {
    color: HUD.success,
    fontSize: 10,
  },
  xp: {
    marginLeft: 5,
    color: HUD.yellow,
    fontSize: 9,
    fontWeight: '900',
  },
});
