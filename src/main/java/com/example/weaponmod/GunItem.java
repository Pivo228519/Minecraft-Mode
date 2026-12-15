package com.example.weaponmod;

import net.minecraft.entity.Entity;
import net.minecraft.entity.player.EntityPlayer;
import net.minecraft.item.Item;
import net.minecraft.item.ItemStack;
import net.minecraft.nbt.NBTTagCompound;
import net.minecraft.nbt.NBTTagList;
import net.minecraft.util.ActionResult;
import net.minecraft.util.DamageSource;
import net.minecraft.util.EnumActionResult;
import net.minecraft.util.EnumHand;
import net.minecraft.util.EnumParticleTypes;
import net.minecraft.util.SoundCategory;
import net.minecraft.util.math.AxisAlignedBB;
import net.minecraft.util.math.RayTraceResult;
import net.minecraft.util.math.Vec3d;
import net.minecraft.world.World;

import java.util.List;

public class GunItem extends Item
{
    private final GunDefinition def;

    public GunItem(GunDefinition def)
    {
        this.def = def;
        setRegistryName(WeaponMod.MODID, def.name);
        setUnlocalizedName(WeaponMod.MODID + "." + def.name);
        setCreativeTab(net.minecraft.creativetab.CreativeTabs.COMBAT);
        setMaxStackSize(1);
        setMaxDamage(500);
    }

    public GunDefinition getDefinition() { return def; }

    public float getDamage() { return (float) (def.damage * ConfigHandler.damageMultiplier); }
    public int getCooldown() { return (int) Math.max(1, def.cooldown * ConfigHandler.cooldownMultiplier); }
    public double getRange() { return def.range; }
    public float getBaseKnockback() { return def.knockback; }
    public int getMagazineSize() { return def.magazineSize; }
    public int getPellets() { return def.pellets; }
    public float getArmorPenetration() { return def.armorPenetration; }
    public String getFireMode() { return def.fireMode; }
    public boolean isAuto() { return def.autoFire; }

    public String getCurrentFireMode(ItemStack stack)
    {
        NBTTagCompound tag = stack.getTagCompound();
        if (tag == null || !tag.hasKey("fireMode")) return def.fireMode;
        return tag.getString("fireMode");
    }

    public void cycleFireMode(ItemStack stack)
    {
        if (!def.autoFire) return;
        String cur = getCurrentFireMode(stack);
        String next = cur.equals("auto") ? "single" : "auto";
        if (stack.getTagCompound() == null) stack.setTagCompound(new NBTTagCompound());
        stack.getTagCompound().setString("fireMode", next);
    }

    public Item getAmmoItem()
    {
        Item it = Item.getByNameOrId(def.ammo);
        return it == null ? ModItems.BULLET : it;
    }

    // NBT helpers
    public static int getCurrentAmmo(ItemStack stack)
    {
        NBTTagCompound tag = stack.getTagCompound();
        if (tag == null || !tag.hasKey("ammo"))
        {
            if (stack.getItem() instanceof GunItem)
                return ((GunItem) stack.getItem()).getMagazineSize();
            return 0;
        }
        return tag.getInteger("ammo");
    }

    public static void setCurrentAmmo(ItemStack stack, int v)
    {
        if (stack.getTagCompound() == null) stack.setTagCompound(new NBTTagCompound());
        stack.getTagCompound().setInteger("ammo", v);
    }

    public static NBTTagList getAttachments(ItemStack stack)
    {
        NBTTagCompound tag = stack.getTagCompound();
        if (tag == null || !tag.hasKey("attachments")) return new NBTTagList();
        return tag.getTagList("attachments", 8); // strings
    }

    public static void setAttachments(ItemStack stack, NBTTagList list)
    {
        if (stack.getTagCompound() == null) stack.setTagCompound(new NBTTagCompound());
        stack.getTagCompound().setTag("attachments", list);
    }

    public static String getAttachmentId(ItemStack stack, AttachmentItem.Slot slot)
    {
        NBTTagList list = getAttachments(stack);
        for (int i = 0; i < list.tagCount(); i++)
        {
            String id = list.getStringTagAt(i);
            // id format: slot:name
            if (id.startsWith(slot.name() + ":")) return id.substring(slot.name().length() + 1);
        }
        return null;
    }

    public float getRecoilMultiplier(ItemStack stack)
    {
        float m = 1.0F;
        for (AttachmentItem.Slot s : AttachmentItem.Slot.values())
        {
            String id = getAttachmentId(stack, s);
            if (id != null)
            {
                AttachmentItem a = findAttachment(id);
                if (a != null) m *= a.getRecoilMultiplier();
            }
        }
        return m;
    }

    public float getSpreadMultiplier(ItemStack stack)
    {
        float m = 1.0F;
        for (AttachmentItem.Slot s : AttachmentItem.Slot.values())
        {
            String id = getAttachmentId(stack, s);
            if (id != null)
            {
                AttachmentItem a = findAttachment(id);
                if (a != null) m *= a.getSpreadMultiplier();
            }
        }
        return m;
    }

    public float getZoom(ItemStack stack)
    {
        String id = getAttachmentId(stack, AttachmentItem.Slot.SCOPE);
        if (id == null) return 1.0F;
        AttachmentItem a = findAttachment(id);
        return a == null ? 1.0F : a.getZoom();
    }

    private AttachmentItem findAttachment(String name)
    {
        for (Item it : ModItems.ITEMS)
        {
            if (it instanceof AttachmentItem && ((AttachmentItem) it).getAttachmentName().equals(name))
                return (AttachmentItem) it;
        }
        return null;
    }

    public MagazineItem getMagazineItem()
    {
        for (Item it : ModItems.ITEMS)
        {
            if (it instanceof MagazineItem && ((MagazineItem) it).getGunName().equals(def.name))
                return (MagazineItem) it;
        }
        return null;
    }

    public void reload(EntityPlayer player, ItemStack stack)
    {
        int cur = getCurrentAmmo(stack);
        if (cur >= getMagazineSize()) return;

        // Prefer magazines
        MagazineItem mag = getMagazineItem();
        if (mag != null)
        {
            for (int i = 0; i < player.inventory.getSizeInventory(); i++)
            {
                ItemStack s = player.inventory.getStackInSlot(i);
                if (!s.isEmpty() && s.getItem() == mag)
                {
                    s.shrink(1);
                    if (s.isEmpty()) player.inventory.setInventorySlotContents(i, net.minecraft.item.ItemStack.EMPTY);
                    setCurrentAmmo(stack, Math.min(getMagazineSize(), mag.getCapacity()));
                    player.world.playSound(null, player.posX, player.posY, player.posZ,
                            ModSounds.RELOAD, SoundCategory.PLAYERS, 0.7F, 1.5F);
                    return;
                }
            }
        }

        int need = getMagazineSize() - cur;
        int consumed = 0;
        Item ammo = getAmmoItem();
        for (int i = 0; i < player.inventory.getSizeInventory() && consumed < need; i++)
        {
            ItemStack s = player.inventory.getStackInSlot(i);
            if (!s.isEmpty() && s.getItem() == ammo)
            {
                int take = Math.min(need - consumed, s.getCount());
                s.shrink(take);
                if (s.isEmpty()) player.inventory.setInventorySlotContents(i, net.minecraft.item.ItemStack.EMPTY);
                consumed += take;
            }
        }
        if (consumed > 0)
        {
            setCurrentAmmo(stack, cur + consumed);
            player.world.playSound(null, player.posX, player.posY, player.posZ,
                    ModSounds.RELOAD, SoundCategory.PLAYERS, 0.7F, 1.5F);
        }
        else
        {
            player.world.playSound(null, player.posX, player.posY, player.posZ,
                    net.minecraft.init.SoundEvents.BLOCK_LEVER_CLICK, SoundCategory.PLAYERS, 0.6F, 1.0F);
        }
    }

    // Server-side shooting (called from MessageShoot handler)
    public void shoot(EntityPlayer player, ItemStack stack)
    {
        World world = player.world;
        if (player.getCooldownTracker().hasCooldown(this)) return;

        if (!player.capabilities.isCreativeMode)
        {
            int ammo = getCurrentAmmo(stack);
            if (ammo <= 0)
            {
                world.playSound(null, player.posX, player.posY, player.posZ,
                        ModSounds.EMPTY_CLICK, SoundCategory.PLAYERS, 0.6F, 1.0F);
                player.getCooldownTracker().setCooldown(this, 5);
                return;
            }
            setCurrentAmmo(stack, ammo - 1);
        }

        player.getCooldownTracker().setCooldown(this, getCooldown());

        float spread = getSpreadMultiplier(stack);
        for (int p = 0; p < getPellets(); p++)
        {
            float pitch = player.rotationPitch + (world.rand.nextFloat() - 0.5F) * spread * 2.0F;
            float yaw = player.rotationYaw + (world.rand.nextFloat() - 0.5F) * spread * 2.0F;
            EntityBullet bullet = new EntityBullet(world, player, getDamage(), getBaseKnockback() * getRecoilMultiplier(stack), getArmorPenetration());
            bullet.shoot(player, pitch, yaw, 0.0F, 3.0F, 0.0F);
            world.spawnEntity(bullet);
        }

        Vec3d start = player.getPositionEyes(1.0F);
        Vec3d dir = player.getLookVec();
        world.spawnParticle(EnumParticleTypes.SMOKE_LARGE,
                start.x + dir.x * 0.5, start.y + dir.y * 0.5, start.z + dir.z * 0.5,
                dir.x * 0.3, dir.y * 0.3, dir.z * 0.3);
        for (int i = 0; i < 4; i++)
            world.spawnParticle(EnumParticleTypes.FLAME,
                    start.x + dir.x * 0.3 + (world.rand.nextFloat() - 0.5F) * 0.1,
                    start.y + dir.y * 0.3 + (world.rand.nextFloat() - 0.5F) * 0.1,
                    start.z + dir.z * 0.3 + (world.rand.nextFloat() - 0.5F) * 0.1,
                    dir.x * 0.1, dir.y * 0.1, dir.z * 0.1);
        world.playSound(null, player.posX, player.posY, player.posZ,
                ModSounds.GUNSHOT, SoundCategory.PLAYERS, 0.7F, 1.5F);
        if (!player.capabilities.isCreativeMode)
            stack.damageItem(1, player);
    }


    @Override
    public void onCreated(ItemStack stack, World world, EntityPlayer player)
    {
        setCurrentAmmo(stack, getMagazineSize());
    }

    // keep right-click for attach (server-side) and ADS happens client-side
    @Override
    public ActionResult<ItemStack> onItemRightClick(World world, EntityPlayer player, EnumHand hand)
    {
        ItemStack stack = player.getHeldItem(hand);
        if (world.isRemote)
        {
            // attach handled server-side; nothing client-side to predict
            if (player.isSneaking())
            {
                return new ActionResult<>(EnumActionResult.SUCCESS, stack);
            }
            return new ActionResult<>(EnumActionResult.SUCCESS, stack);
        }

        if (player.isSneaking())
        {
            ItemStack off = player.getHeldItemOffhand();
            if (off.getItem() instanceof AttachmentItem)
            {
                AttachmentItem att = (AttachmentItem) off.getItem();
                NBTTagList list = getAttachments(stack);
                NBTTagList newList = new NBTTagList();
                for (int i = 0; i < list.tagCount(); i++)
                {
                    String id = list.getStringTagAt(i);
                    if (!id.startsWith(att.getSlot().name() + ":")) newList.appendTag(new net.minecraft.nbt.NBTTagString(id));
                }
                newList.appendTag(new net.minecraft.nbt.NBTTagString(att.getSlot().name() + ":" + att.getAttachmentName()));
                setAttachments(stack, newList);
                off.shrink(1);
                if (off.isEmpty()) player.setHeldItem(EnumHand.OFF_HAND, net.minecraft.item.ItemStack.EMPTY);
                world.playSound(null, player.posX, player.posY, player.posZ,
                        net.minecraft.init.SoundEvents.BLOCK_ANVIL_USE, SoundCategory.PLAYERS, 0.6F, 1.5F);
                return new ActionResult<>(EnumActionResult.SUCCESS, stack);
            }
        }

        return new ActionResult<>(EnumActionResult.SUCCESS, stack);
    }
}
