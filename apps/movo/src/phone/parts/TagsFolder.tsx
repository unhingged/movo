import { View } from 'react-native';
import { Pick, Press } from '@/kit';
import { haptic, Icon, T, useColours } from '@/look';

interface TagsFolderProps {
  tags: { id: string; name: string; on: boolean }[]; onTags: (on: string[]) => void;
  /** Where it goes: '' is the folder its tags lead to */
  folder: string; byTags?: string | null; folders: { id: string; path: string }[]; onFolder: (id: string) => void;
}

/** The tags of a title and the folder they lead to. What isn't on has a plus: pressing it adds it. */
export function TagsFolder({ tags, onTags, folder, byTags, folders, onFolder }: TagsFolderProps) {
  const c = useColours(), on = tags.filter((t) => t.on).map((t) => t.id);
  return (
    <View style={{ marginBottom: 24 }}>
      {tags.length > 0 && <T kind="head" style={{ marginHorizontal: 4, marginBottom: 10 }}>Tags</T>}
      <View accessibilityLabel="Tags" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {tags.map((t) => (
          <Press key={t.id} role="switch" label={t.name} state={{ checked: t.on }} round={99} onPress={() => { haptic.choose(); onTags(t.on ? on.filter((x) => x !== t.id) : [...on, t.id]); }}>
            <View style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 13, paddingRight: 16, paddingVertical: 6, borderRadius: 99, backgroundColor: t.on ? c.key : c.card, borderWidth: 1, borderColor: t.on ? c.key : c.sep }}>
              <Icon name={t.on ? 'check' : 'plus'} size={14} color={t.on ? c.onkey : c.label2} bold={2.6} grows />
              <T style={{ color: t.on ? c.onkey : c.label2, fontSize: 16, lineHeight: 22, fontWeight: '600', flexShrink: 1 }}>{t.name}</T>
            </View>
          </Press>
        ))}
      </View>
      {folders.length > 0 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 }}><T style={{ fontWeight: '600' }}>Folder</T><View style={{ flexShrink: 1 }}><Pick label="Folder" value={folder} items={[['', `By its tags${byTags ? `: ${byTags}` : ''}`], ...folders.map((f): [string, string] => [f.id, f.path])]} onChange={onFolder} /></View></View>}
    </View>
  );
}
