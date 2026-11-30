/**
 * Route transition: the layout content fades in when it mounts (honors reduced motion via the
 * global media query in index.css). Loading is handled by the Suspense fallback in App.jsx;
 * there is no artificial delay and no placeholder that would shift the footer when content lands.
 */
const PageTransitionLoader = ({ children }) => {
  return (
    <div className="animate-fade">
      {children}
    </div>
  );
};

export default PageTransitionLoader;
