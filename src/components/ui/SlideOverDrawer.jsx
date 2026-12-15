import SurfaceDialog from './SurfaceDialog'

export default function SlideOverDrawer({ placement = 'right', ...props }) {
  return <SurfaceDialog {...props} placement={placement} />
}
