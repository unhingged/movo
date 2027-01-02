import { Image } from 'expo-image';
import { memo } from 'react';
import { StyleSheet } from 'react-native';

/** The soft light on the ground of a page. A picture of its own (scripts/ground.ts draws it from lights.ts), because gradients on a dark screen show rings where one step of grey meets the next. It is a part of the app, so nothing is asked for. */
export const Ground = memo(function Ground() { return <Image source={require('../../../assets/tv/ground.png')} accessible={false} contentFit="fill" cachePolicy="memory" priority="high" style={StyleSheet.absoluteFill} />; });
