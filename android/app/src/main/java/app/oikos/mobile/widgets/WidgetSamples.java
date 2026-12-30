package app.oikos.mobile.widgets;

import org.json.JSONObject;

/** Beispiele für die Vorschau (Einstellungen vor der ersten Anmeldung, Bilder in der Widget-Auswahl, Tests). */
final class WidgetSamples {
    private WidgetSamples() {}

    static JSONObject of(WidgetKind kind, boolean de) {
        try { return new JSONObject(json(kind, de)); } catch (Exception e) { throw new IllegalStateException(e); }
    }

    private static String json(WidgetKind kind, boolean de) {
        switch (kind) {
            case PRAYERS: return de
                ? "{'items':[{'title':'Bitte betet für meine Prüfung am Freitag','body':'Ich bin nervös und wünsche mir Frieden und einen klaren Kopf.','name':'Anna'},{}]}"
                : "{'items':[{'title':'Please pray for my exam on Friday','body':'I am nervous and long for peace and a clear mind.','name':'Anna'},{}]}";
            case CREEDS: return de
                ? "{'items':[{'title':'Jesus Christus ist mein König, dem ich mich in jedem Lebensbereich unterordne.','body':'Psalm 47,8','name':'Jesus Christus ist mein Herr'},{}]}"
                : "{'items':[{'title':'Jesus Christ is my King. I submit every area of my life to him.','body':'Psalm 47:8','name':'Jesus Christ is my Lord'},{}]}";
            case STREAK: return "{'streak':{'current':12,'prayed_today':true,'week':[true,true,true,false,false,false,false]}}";
            case PEOPLE: return de
                ? "{'items':[{'title':'Jonas','body':'Dass er Jesus kennenlernt und neue Hoffnung findet.'},{}]}"
                : "{'items':[{'title':'Jonas','body':'That he meets Jesus and finds new hope.'},{}]}";
            case VERSE: return de
                ? "{'items':[{'title':'Dein Wort ist meines Fußes Leuchte und ein Licht auf meinem Wege.','body':'Psalm 119,105'},{}]}"
                : "{'items':[{'title':'Thy word is a lamp unto my feet, and a light unto my path.','body':'Psalm 119:105'},{}]}";
            case QUESTION: return de
                ? "{'items':[{'title':'Wofür bist du Gott heute dankbar?','name':'🙌','count':7}]}"
                : "{'items':[{'title':'What are you thankful to God for today?','name':'🙌','count':7}]}";
            case NEXT: return "{'items':[{'title':'" + (de ? "Johannes lesen" : "Reading John") + "','name':'" + (de ? "Bibelstudium" : "Bible study") + "','at':'2027-01-06T18:00:00+00:00'}]}";
            default: return "{}";
        }
    }
}
