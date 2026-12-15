package com.example.weaponmod;

import com.google.gson.Gson;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.List;

public class GunRegistry
{
    public static final List<GunDefinition> GUNS = new ArrayList<>();

    public static void load()
    {
        try (InputStreamReader reader = new InputStreamReader(
                GunRegistry.class.getResourceAsStream("/assets/weaponmod/guns.json"), "UTF-8"))
        {
            GunDefinition[] arr = new Gson().fromJson(reader, GunDefinition[].class);
            if (arr != null) for (GunDefinition d : arr) if (d != null && d.name != null) GUNS.add(d);
        }
        catch (Exception e)
        {
            // fallback: empty
        }
    }

    public static GunDefinition get(String name)
    {
        for (GunDefinition d : GUNS) if (d.name.equals(name)) return d;
        return null;
    }
}
