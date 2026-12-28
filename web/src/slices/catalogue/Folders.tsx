import { Page, Slot } from '../../kit';
import { FolderGroup } from './FolderEdit';
import './catalogue.css';

export default function Folders() {
  return <Page title="Folders"><FolderGroup /><Slot name="left-out" /></Page>;
}
