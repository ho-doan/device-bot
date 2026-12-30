package io.devicebot.uitree.v2;

import android.app.UiAutomation;
import android.graphics.Point;
import android.graphics.Rect;
import android.os.Build;
import android.util.Xml;
import android.view.Display;
import android.view.accessibility.AccessibilityNodeInfo;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import org.xmlpull.v1.XmlSerializer;

final class TreeSnapshot {
    private static final int MAX_BYTES = 4 * 1024 * 1024;
    private static final int MAX_NODES = 10_000;
    private static final int MAX_DEPTH = 128;
    private static final byte[] NO_SNAPSHOT = new byte[0];

    @SuppressWarnings("deprecation")
    static byte[] capture(UiAutomation automation, Display display) throws IOException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            automation.clearCache();
        }
        AccessibilityNodeInfo root = automation.getRootInActiveWindow();
        if (root == null || display == null) return NO_SNAPSHOT;

        Point size = new Point();
        display.getRealSize(size);
        BoundedXml bytes = new BoundedXml();
        XmlSerializer xml = Xml.newSerializer();
        try {
            xml.setOutput(bytes, "UTF-8");
            xml.startDocument("UTF-8", true);
            xml.startTag(null, "hierarchy");
            attribute(xml, "rotation", display.getRotation());
            new TreeSnapshot(xml, size).writeNode(root, 0, 0);
            xml.endTag(null, "hierarchy");
            xml.endDocument();
        } catch (SnapshotLimit exceeded) {
            return NO_SNAPSHOT;
        }
        return bytes.buffer.toByteArray();
    }

    private final XmlSerializer xml;
    private final Point screen;
    private int nodes;

    private TreeSnapshot(XmlSerializer xml, Point screen) {
        this.xml = xml;
        this.screen = screen;
    }

    private void writeNode(AccessibilityNodeInfo node, int index, int depth) throws IOException {
        if (depth >= MAX_DEPTH || ++nodes > MAX_NODES) throw new SnapshotLimit();
        xml.startTag(null, "node");
        attribute(xml, "index", index);
        attribute(xml, "text", node.getText());
        attribute(xml, "resource-id", node.getViewIdResourceName());
        attribute(xml, "class", node.getClassName());
        attribute(xml, "package", node.getPackageName());
        attribute(xml, "content-desc", node.getContentDescription());
        attribute(xml, "checkable", node.isCheckable());
        attribute(xml, "checked", node.isChecked());
        attribute(xml, "clickable", node.isClickable());
        attribute(xml, "enabled", node.isEnabled());
        attribute(xml, "focusable", node.isFocusable());
        attribute(xml, "focused", node.isFocused());
        attribute(xml, "scrollable", node.isScrollable());
        attribute(xml, "long-clickable", node.isLongClickable());
        attribute(xml, "password", node.isPassword());
        attribute(xml, "selected", node.isSelected());
        Rect bounds = new Rect();
        node.getBoundsInScreen(bounds);
        bounds.intersect(0, 0, screen.x, screen.y);
        attribute(xml, "bounds", bounds.toShortString());
        for (int childIndex = 0; childIndex < node.getChildCount(); childIndex++) {
            AccessibilityNodeInfo child = node.getChild(childIndex);
            if (child != null && child.isVisibleToUser()) {
                writeNode(child, childIndex, depth + 1);
            }
        }
        xml.endTag(null, "node");
    }

    private static void attribute(XmlSerializer xml, String name, Object value) throws IOException {
        String text = value == null ? "" : value.toString();
        StringBuilder cleaned = new StringBuilder(text.length());
        text.codePoints().forEach(codePoint -> {
            if (codePoint == 9 || codePoint == 10 || codePoint == 13
                    || (32 <= codePoint && codePoint <= 0xD7FF)
                    || (0xE000 <= codePoint && codePoint <= 0xFFFD)
                    || codePoint >= 0x10000) {
                cleaned.appendCodePoint(codePoint);
            } else {
                cleaned.append('.');
            }
        });
        xml.attribute(null, name, cleaned.toString());
    }

    private static final class SnapshotLimit extends IOException {}

    private static final class BoundedXml extends OutputStream {
        private final ByteArrayOutputStream buffer = new ByteArrayOutputStream();

        @Override
        public void write(int value) throws IOException {
            if (buffer.size() == MAX_BYTES) throw new SnapshotLimit();
            buffer.write(value);
        }

        @Override
        public void write(byte[] value, int start, int length) throws IOException {
            if (length > MAX_BYTES - buffer.size()) throw new SnapshotLimit();
            buffer.write(value, start, length);
        }
    }
}
